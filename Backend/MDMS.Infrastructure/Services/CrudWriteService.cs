using MDMS.Application.DTOs.Crud;
using MDMS.Application.DTOs.Enterprise;
using MDMS.Application.DTOs.Settings;
using MDMS.Application.DTOs.Zone;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using MDMS.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class CrudWriteService : ICrudWriteService
{
    private readonly MdmsDbContext _db;
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly IEmailService _emailService;

    public CrudWriteService(
        MdmsDbContext db,
        UserManager<ApplicationUser> userManager,
        IEmailService emailService)
    {
        _db = db;
        _userManager = userManager;
        _emailService = emailService;
    }

    public async Task<ZoneSummaryDto> CreateZoneAsync(
        CreateZoneRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (request.AssignedAdminId.HasValue)
        {
            var adminExists = await _db.Users.AnyAsync(
                u => u.Id == request.AssignedAdminId.Value && u.Role == UserRole.ZoneAdmin, ct);
            if (!adminExists)
            {
                throw new ArgumentException("AssignedAdminId must reference a valid ZoneAdmin user.");
            }
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var nextNumber = (await _db.Zones.CountAsync(ct)) + 1;
        var code = $"ZN-{nextNumber:D3}";
        while (await _db.Zones.AnyAsync(z => z.Code == code, ct))
        {
            nextNumber++;
            code = $"ZN-{nextNumber:D3}";
        }

        var zone = new Zone
        {
            Code = code,
            Name = request.Name.Trim(),
            Location = request.Location.Trim(),
            Pincode = request.Pincode.Trim(),
            Description = request.Description.Trim(),
            AssignedAdminId = request.AssignedAdminId,
            Latitude = request.Latitude ?? 20.5937,
            Longitude = request.Longitude ?? 78.9629,
            Status = EntityStatus.Active
        };

        _db.Zones.Add(zone);
        await _db.SaveChangesAsync(ct);

        _db.ZoneSettings.Add(new ZoneSetting
        {
            ZoneId = zone.Id,
            HighConsumptionThreshold = 700m,
            LowConsumptionThreshold = 25m,
            AbnormalReadingFrequencyHours = 4,
            InactiveMeterDurationDays = 7,
            EmailEnabled = true,
            SmsEnabled = true
        });

        await AddAuditAsync(actor.DomainUserId, "CREATE_ZONE", $"Zone/{zone.Code}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var adminName = zone.AssignedAdminId.HasValue
            ? await _db.Users.Where(u => u.Id == zone.AssignedAdminId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct) ?? "Unassigned"
            : "Unassigned";

        return new ZoneSummaryDto(
            zone.Id, zone.Code, zone.Name, zone.Location, zone.Pincode,
            zone.Description, zone.AssignedAdminId, adminName, 0, zone.Status.ToString());
    }

    public async Task<ZoneSummaryDto> UpdateZoneAsync(
        int id,
        UpdateZoneRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zone = await _db.Zones
            .Include(z => z.Meters)
            .FirstOrDefaultAsync(z => z.Id == id, ct)
            ?? throw new KeyNotFoundException($"Zone {id} was not found.");

        EnsureConcurrency(zone.Version, request.ExpectedVersion);

        zone.Name = request.Name.Trim();
        zone.Location = request.Location.Trim();
        zone.Pincode = request.Pincode.Trim();
        zone.Description = request.Description.Trim();
        zone.AssignedAdminId = request.AssignedAdminId;
        zone.Latitude = request.Latitude ?? zone.Latitude;
        zone.Longitude = request.Longitude ?? zone.Longitude;
        zone.Version++;

        await AddAuditAsync(actor.DomainUserId, "UPDATE_ZONE", $"Zone/{zone.Code}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        var adminName = zone.AssignedAdminId.HasValue
            ? await _db.Users.Where(u => u.Id == zone.AssignedAdminId.Value).Select(u => u.Name).FirstOrDefaultAsync(ct) ?? "Unassigned"
            : "Unassigned";

        return new ZoneSummaryDto(
            zone.Id, zone.Code, zone.Name, zone.Location, zone.Pincode,
            zone.Description, zone.AssignedAdminId, adminName, zone.Meters.Count, zone.Status.ToString());
    }

    public async Task<StatusChangeResponseDto> UpdateZoneStatusAsync(
        int id,
        UpdateStatusRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var zone = await _db.Zones.FirstOrDefaultAsync(z => z.Id == id, ct)
            ?? throw new KeyNotFoundException($"Zone {id} was not found.");

        EnsureConcurrency(zone.Version, request.ExpectedVersion);
        var newStatus = ParseStatus(request.Status);
        var affectedMeters = await _db.Meters.CountAsync(m => m.ZoneId == id, ct);

        zone.Status = newStatus;
        zone.Version++;

        var action = newStatus == EntityStatus.Active ? "ACTIVATE_ZONE" : "DEACTIVATE_ZONE";
        await AddAuditAsync(actor.DomainUserId, action, $"Zone/{zone.Code}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new StatusChangeResponseDto(
            zone.Id,
            zone.Status.ToString(),
            affectedMeters,
            $"Zone {zone.Name} is now {zone.Status} ({affectedMeters} meters in zone).");
    }

    public async Task<MeterListItemDto> CreateMeterAsync(
        CreateMeterRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        int targetZoneId;
        if (actor.Role == "ZoneAdmin")
        {
            if (request.ZoneId.HasValue && request.ZoneId.Value != actor.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin can only create meters in their assigned zone.");
            }
            targetZoneId = actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }
        else
        {
            targetZoneId = request.ZoneId ?? throw new ArgumentException("ZoneId is required.");
        }

        var meterNumber = request.MeterNumber.Trim().ToUpperInvariant();
        if (await _db.Meters.AnyAsync(m => m.MeterNumber == meterNumber, ct))
        {
            throw new ArgumentException($"Meter number '{meterNumber}' already exists.");
        }

        var zone = await _db.Zones.FirstOrDefaultAsync(z => z.Id == targetZoneId, ct)
            ?? throw new KeyNotFoundException($"Zone {targetZoneId} was not found.");

        var owner = await _db.Users.FirstOrDefaultAsync(
            u => u.Id == request.OwnerId && u.Role == UserRole.Customer, ct)
            ?? throw new ArgumentException("OwnerId must reference an existing Customer.");

        if (owner.ZoneId != targetZoneId)
        {
            throw new ArgumentException("Customer and Meter must belong to the same zone.");
        }

        var meter = new Meter
        {
            MeterNumber = meterNumber,
            OwnerId = owner.Id,
            ZoneId = zone.Id,
            Address = request.Address.Trim(),
            TariffCategory = request.TariffCategory.Trim(),
            Status = EntityStatus.Active,
            LastReading = 0m,
            InstalledDate = DateTime.UtcNow
        };

        _db.Meters.Add(meter);
        await AddAuditAsync(actor.DomainUserId, "CREATE_METER", $"Meter/{meter.MeterNumber}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new MeterListItemDto(
            meter.Id, meter.MeterNumber, owner.Id, owner.Name,
            zone.Id, zone.Name, meter.Status.ToString(), meter.LastReading, meter.TariffCategory);
    }

    public async Task<MeterListItemDto> UpdateMeterAsync(
        int id,
        UpdateMeterRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var meter = await _db.Meters.FirstOrDefaultAsync(m => m.Id == id, ct)
            ?? throw new KeyNotFoundException($"Meter {id} was not found.");

        if (actor.Role == "ZoneAdmin" && (meter.ZoneId != actor.ZoneId || request.ZoneId != actor.ZoneId))
        {
            throw new UnauthorizedAccessException("Zone Admin can only manage meters in their assigned zone.");
        }

        EnsureConcurrency(meter.Version, request.ExpectedVersion);

        var zone = await _db.Zones.FirstOrDefaultAsync(z => z.Id == request.ZoneId, ct)
            ?? throw new KeyNotFoundException($"Zone {request.ZoneId} was not found.");

        var owner = await _db.Users.FirstOrDefaultAsync(
            u => u.Id == request.OwnerId && u.Role == UserRole.Customer, ct)
            ?? throw new ArgumentException("OwnerId must reference an existing Customer.");

        if (owner.ZoneId != zone.Id)
        {
            throw new ArgumentException("Customer and Meter must belong to the same zone.");
        }

        meter.OwnerId = owner.Id;
        meter.ZoneId = zone.Id;
        meter.Address = request.Address.Trim();
        meter.TariffCategory = request.TariffCategory.Trim();
        meter.Version++;

        await AddAuditAsync(actor.DomainUserId, "UPDATE_METER", $"Meter/{meter.MeterNumber}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new MeterListItemDto(
            meter.Id, meter.MeterNumber, owner.Id, owner.Name,
            zone.Id, zone.Name, meter.Status.ToString(), meter.LastReading, meter.TariffCategory);
    }

    public async Task<StatusChangeResponseDto> UpdateMeterStatusAsync(
        int id,
        UpdateStatusRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var meter = await _db.Meters.FirstOrDefaultAsync(m => m.Id == id, ct)
            ?? throw new KeyNotFoundException($"Meter {id} was not found.");

        if (actor.Role == "ZoneAdmin" && meter.ZoneId != actor.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin can only update meters in their assigned zone.");
        }

        EnsureConcurrency(meter.Version, request.ExpectedVersion);
        meter.Status = ParseStatus(request.Status);
        meter.Version++;

        var action = meter.Status == EntityStatus.Active ? "ACTIVATE_METER" : "DEACTIVATE_METER";
        await AddAuditAsync(actor.DomainUserId, action, $"Meter/{meter.MeterNumber}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new StatusChangeResponseDto(meter.Id, meter.Status.ToString(), 1, $"Meter {meter.MeterNumber} is now {meter.Status}.");
    }

    public async Task<CustomerListItemDto> CreateCustomerAsync(
        CreateCustomerRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (actor.Role != "ZoneAdmin")
        {
            throw new UnauthorizedAccessException("Only Zone Admins can create customers.");
        }

        var zoneId = actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        var email = request.Email.Trim().ToLowerInvariant();

        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == email, ct) ||
            await _userManager.FindByEmailAsync(email) is not null)
        {
            throw new ArgumentException($"Email '{email}' is already registered.");
        }

        await using var tx = await _db.Database.BeginTransactionAsync(ct);

        var appUser = new ApplicationUser
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            PhoneNumber = request.Phone.Trim(),
            IsActive = true
        };

        var tempPassword = $"Mdms!{Guid.NewGuid():N}"[..16];
        var createResult = await _userManager.CreateAsync(appUser, tempPassword);
        if (!createResult.Succeeded)
        {
            throw new ArgumentException(string.Join("; ", createResult.Errors.Select(e => e.Description)));
        }

        var roleResult = await _userManager.AddToRoleAsync(appUser, UserRole.Customer.ToString());
        if (!roleResult.Succeeded)
        {
            throw new ArgumentException(string.Join("; ", roleResult.Errors.Select(e => e.Description)));
        }

        var customer = new User
        {
            Name = request.Name.Trim(),
            Email = email,
            Phone = request.Phone.Trim(),
            Role = UserRole.Customer,
            ZoneId = zoneId,
            IdentityUserId = appUser.Id,
            Status = EntityStatus.Active,
            CreatedAtUtc = DateTime.UtcNow
        };

        _db.Users.Add(customer);
        await _db.SaveChangesAsync(ct);

        _db.UserNotificationPreferences.Add(new UserNotificationPreference
        {
            UserId = customer.Id,
            EmailEnabled = true,
            SmsEnabled = false
        });

        await AddAuditAsync(actor.DomainUserId, "CREATE_CUSTOMER", $"Customer/{customer.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var setupToken = await _userManager.GeneratePasswordResetTokenAsync(appUser);
        await _emailService.SendAccountSetupEmailAsync(customer.Email, customer.Name, setupToken, ct);

        return new CustomerListItemDto(customer.Id, customer.Name, customer.Email, customer.Phone, 0, customer.Status.ToString());
    }

    public async Task<CustomerListItemDto> UpdateCustomerAsync(
        int id,
        UpdateCustomerRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var customer = await _db.Users
            .Include(u => u.Meters)
            .FirstOrDefaultAsync(u => u.Id == id && u.Role == UserRole.Customer, ct)
            ?? throw new KeyNotFoundException($"Customer {id} was not found.");

        if (actor.Role == "ZoneAdmin" && customer.ZoneId != actor.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin can only update customers in their assigned zone.");
        }

        EnsureConcurrency(customer.Version, request.ExpectedVersion);

        customer.Name = request.Name.Trim();
        customer.Phone = request.Phone.Trim();
        customer.Version++;

        await AddAuditAsync(actor.DomainUserId, "UPDATE_CUSTOMER", $"Customer/{customer.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new CustomerListItemDto(customer.Id, customer.Name, customer.Email, customer.Phone, customer.Meters.Count, customer.Status.ToString());
    }

    public async Task<StatusChangeResponseDto> UpdateCustomerStatusAsync(
        int id,
        UpdateStatusRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var customer = await _db.Users.FirstOrDefaultAsync(u => u.Id == id && u.Role == UserRole.Customer, ct)
            ?? throw new KeyNotFoundException($"Customer {id} was not found.");

        if (actor.Role == "ZoneAdmin" && customer.ZoneId != actor.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin can only manage customers in their assigned zone.");
        }

        EnsureConcurrency(customer.Version, request.ExpectedVersion);
        customer.Status = ParseStatus(request.Status);
        customer.Version++;

        await SyncIdentityActiveStateAsync(customer.IdentityUserId, customer.Status == EntityStatus.Active);

        var action = customer.Status == EntityStatus.Active ? "ACTIVATE_CUSTOMER" : "DEACTIVATE_CUSTOMER";
        await AddAuditAsync(actor.DomainUserId, action, $"Customer/{customer.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new StatusChangeResponseDto(customer.Id, customer.Status.ToString(), 1, $"Customer {customer.Name} is now {customer.Status}.");
    }

    public async Task<EnterpriseUserItemDto> UpdateUserAsync(
        int id,
        UpdateUserRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var user = await _db.Users
            .Include(u => u.Zone)
            .FirstOrDefaultAsync(u => u.Id == id, ct)
            ?? throw new KeyNotFoundException($"User {id} was not found.");

        EnsureConcurrency(user.Version, request.ExpectedVersion);

        if (!Enum.TryParse<UserRole>(request.Role.Trim(), ignoreCase: true, out var newRole))
        {
            throw new ArgumentException($"Invalid role '{request.Role}'.");
        }

        user.Name = request.Name.Trim();
        user.Phone = request.Phone.Trim();
        user.Role = newRole;
        user.ZoneId = request.ZoneId;
        user.Version++;

        await AddAuditAsync(actor.DomainUserId, "UPDATE_USER", $"User/{user.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        var zoneName = user.ZoneId.HasValue
            ? await _db.Zones.Where(z => z.Id == user.ZoneId.Value).Select(z => z.Name).FirstOrDefaultAsync(ct) ?? "Unassigned"
            : "All Zones";

        return new EnterpriseUserItemDto(
            user.Id, user.Name, user.Email, user.Role.ToString(), user.ZoneId, zoneName, user.Status.ToString());
    }

    public async Task<StatusChangeResponseDto> UpdateUserStatusAsync(
        int id,
        UpdateStatusRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (id == actor.DomainUserId)
        {
            throw new ArgumentException("You cannot deactivate or change status of your own account.");
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id, ct)
            ?? throw new KeyNotFoundException($"User {id} was not found.");

        EnsureConcurrency(user.Version, request.ExpectedVersion);
        user.Status = ParseStatus(request.Status);
        user.Version++;

        await SyncIdentityActiveStateAsync(user.IdentityUserId, user.Status == EntityStatus.Active);

        var action = user.Status == EntityStatus.Active ? "ACTIVATE_USER" : "DEACTIVATE_USER";
        await AddAuditAsync(actor.DomainUserId, action, $"User/{user.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new StatusChangeResponseDto(user.Id, user.Status.ToString(), 1, $"User {user.Name} is now {user.Status}.");
    }

    public async Task<UserProfileDto> UpdateProfileAsync(
        UpdateProfileRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var user = await _db.Users
            .Include(u => u.Zone)
            .Include(u => u.NotificationPreference)
            .FirstOrDefaultAsync(u => u.Id == actor.DomainUserId, ct)
            ?? throw new KeyNotFoundException("User profile was not found.");

        user.Name = request.Name.Trim();
        user.Phone = request.Phone.Trim();
        user.Version++;

        // Only change notification flags that were sent; the personal-info form omits them
        // and must not switch notifications off as a side effect.
        user.NotificationPreference ??= new UserNotificationPreference { UserId = user.Id };
        if (request.EmailNotificationsEnabled is { } emailEnabled)
        {
            user.NotificationPreference.EmailEnabled = emailEnabled;
        }

        if (request.SmsNotificationsEnabled is { } smsEnabled)
        {
            user.NotificationPreference.SmsEnabled = smsEnabled;
        }

        await AddAuditAsync(actor.DomainUserId, "UPDATE_PROFILE", $"User/{user.Email}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new UserProfileDto(
            user.Id, user.Name, user.Email, user.Phone, user.Role.ToString(),
            user.Zone?.Name, user.NotificationPreference.EmailEnabled, user.NotificationPreference.SmsEnabled);
    }

    public async Task<ZoneSettingDto> UpdateZoneSettingsAsync(
        UpdateZoneSettingRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        if (request.LowConsumptionThreshold >= request.HighConsumptionThreshold)
        {
            throw new ArgumentException("Low consumption threshold must be less than the high consumption threshold.");
        }

        int targetZoneId;
        if (actor.Role == "ZoneAdmin")
        {
            if (request.ZoneId.HasValue && request.ZoneId.Value != actor.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin can only update settings for their assigned zone.");
            }
            targetZoneId = actor.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }
        else
        {
            targetZoneId = request.ZoneId ?? throw new ArgumentException("ZoneId is required.");
        }

        var setting = await _db.ZoneSettings
            .Include(s => s.Zone)
            .FirstOrDefaultAsync(s => s.ZoneId == targetZoneId, ct)
            ?? throw new KeyNotFoundException($"Zone settings for zone {targetZoneId} were not found.");

        EnsureConcurrency(setting.Version, request.ExpectedVersion);

        setting.HighConsumptionThreshold = request.HighConsumptionThreshold;
        setting.LowConsumptionThreshold = request.LowConsumptionThreshold;
        setting.AbnormalReadingFrequencyHours = request.AbnormalReadingFrequencyHours;
        setting.InactiveMeterDurationDays = request.InactiveMeterDurationDays;
        setting.EmailEnabled = request.EmailEnabled;
        setting.SmsEnabled = request.SmsEnabled;
        setting.Version++;

        await AddAuditAsync(actor.DomainUserId, "UPDATE_ZONE_SETTINGS", $"ZoneSetting/{setting.Zone.Code}", AuditStatus.Success, ct);
        await _db.SaveChangesAsync(ct);

        return new ZoneSettingDto(
            setting.ZoneId, setting.Zone.Name, setting.HighConsumptionThreshold,
            setting.LowConsumptionThreshold, setting.AbnormalReadingFrequencyHours,
            setting.InactiveMeterDurationDays, setting.EmailEnabled, setting.SmsEnabled);
    }

    public async Task<EnterpriseSettingDto> UpdateEnterpriseSettingsAsync(
        UpdateEnterpriseSettingRequestDto request,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        var setting = await _db.EnterpriseSettings
            .OrderBy(s => s.Id)
            .FirstOrDefaultAsync(ct)
            ?? throw new KeyNotFoundException("Enterprise settings were not found.");

        EnsureConcurrency(setting.Version, request.ExpectedVersion);

        var before = SnapshotEnterpriseSettings(setting);

        setting.DataRetentionDays = request.DataRetentionDays;
        setting.AutoLogoutMinutes = request.AutoLogoutMinutes;
        setting.AuditLogRetentionDays = request.AuditLogRetentionDays;
        setting.TimeZone = request.TimeZone.Trim();
        setting.DefaultLanguage = request.DefaultLanguage.Trim();
        setting.Currency = request.Currency.Trim();
        if (request.DateFormat is { } dateFormat)
        {
            if (!EnterpriseDateFormats.IsValid(dateFormat.Trim()))
            {
                throw new ArgumentException(
                    $"DateFormat must be one of: {string.Join(", ", EnterpriseDateFormats.All)}.");
            }

            setting.DateFormat = dateFormat.Trim();
        }

        setting.DefaultEmailNotifications = request.DefaultEmailNotifications;
        setting.DefaultSmsNotifications = request.DefaultSmsNotifications;
        setting.Version++;

        // Audit exactly which settings changed (field: { from, to }).
        var after = SnapshotEnterpriseSettings(setting);
        var changes = after
            .Where(pair => !Equals(before[pair.Key], pair.Value))
            .ToDictionary(pair => pair.Key, pair => (object?)new { from = before[pair.Key], to = pair.Value });
        _db.AuditLogs.Add(new AuditEntry(
            AuditActions.Update,
            "EnterpriseSettings",
            setting.Id.ToString(),
            changes.Count == 0
                ? "Saved enterprise settings (no changes)"
                : $"Changed enterprise settings: {string.Join(", ", changes.Keys)}",
            ActorId: actor.DomainUserId,
            ActorRole: actor.Role,
            Metadata: new Dictionary<string, object?> { ["changes"] = changes }).ToEntity(DateTime.UtcNow));
        await _db.SaveChangesAsync(ct);

        return new EnterpriseSettingDto(
            setting.DataRetentionDays, setting.AutoLogoutMinutes, setting.AuditLogRetentionDays,
            setting.TimeZone, setting.DefaultLanguage, setting.Currency,
            setting.DefaultEmailNotifications, setting.DefaultSmsNotifications, setting.DateFormat);
    }

    private static Dictionary<string, object?> SnapshotEnterpriseSettings(EnterpriseSetting s) => new()
    {
        ["dataRetentionDays"] = s.DataRetentionDays,
        ["autoLogoutMinutes"] = s.AutoLogoutMinutes,
        ["auditLogRetentionDays"] = s.AuditLogRetentionDays,
        ["timeZone"] = s.TimeZone,
        ["defaultLanguage"] = s.DefaultLanguage,
        ["currency"] = s.Currency,
        ["dateFormat"] = s.DateFormat,
        ["defaultEmailNotifications"] = s.DefaultEmailNotifications,
        ["defaultSmsNotifications"] = s.DefaultSmsNotifications
    };

    private async Task SyncIdentityActiveStateAsync(int? identityUserId, bool isActive)
    {
        if (!identityUserId.HasValue)
        {
            return;
        }

        var appUser = await _userManager.FindByIdAsync(identityUserId.Value.ToString());
        if (appUser is null)
        {
            throw new InvalidOperationException("The linked identity account was not found.");
        }

        appUser.IsActive = isActive;
        var result = await _userManager.UpdateAsync(appUser);
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(string.Join("; ", result.Errors.Select(e => e.Description)));
        }
    }

    private async Task AddAuditAsync(
        int actorDomainUserId,
        string action,
        string resource,
        AuditStatus status,
        CancellationToken ct)
    {
        var actorName = await _db.Users
            .Where(u => u.Id == actorDomainUserId)
            .Select(u => u.Name)
            .FirstOrDefaultAsync(ct) ?? "System";

        var code = $"LOG-{DateTime.UtcNow:yyyyMMddHHmmssfff}-{Random.Shared.Next(10, 99)}";
        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = code,
            Timestamp = DateTime.UtcNow,
            UserId = actorDomainUserId,
            UserName = actorName,
            Action = action,
            Resource = resource,
            Status = status
        });
    }

    private static EntityStatus ParseStatus(string raw)
    {
        if (!Enum.TryParse<EntityStatus>(raw.Trim(), ignoreCase: true, out var status))
        {
            throw new ArgumentException($"Invalid status '{raw}'. Expected 'Active' or 'Deactivated'.");
        }
        return status;
    }

    private static void EnsureConcurrency(uint currentVersion, uint? expectedVersion)
    {
        if (expectedVersion.HasValue && expectedVersion.Value != currentVersion)
        {
            throw new DbUpdateConcurrencyException("Version mismatch.");
        }
    }
}
