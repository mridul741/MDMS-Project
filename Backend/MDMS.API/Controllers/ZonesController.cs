using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Application.Security;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class ZonesController : ControllerBase
{
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly MdmsDbContext _db;

    public ZonesController(IEnterpriseAdminReadService enterpriseAdminReadService, MdmsDbContext db)
    {
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _db = db;
    }

    public sealed record CreateZoneRequest(
        string Code,
        string Name,
        string Location,
        string Pincode,
        string Description,
        double Latitude,
        double Longitude,
        string AdminName,
        string AdminEmail,
        string? AdminPhone);

    public sealed record UpdateZoneRequest(
        string Name,
        string Location,
        string Pincode,
        string Description,
        double Latitude,
        double Longitude);

    public sealed record UpdateStatusRequest(string Status);

    [HttpGet]
    public async Task<IActionResult> GetZones(
        [FromQuery] string? id = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] int? page = null,
        [FromQuery] int pageSize = 10,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var ws))
        {
            status = ws;
        }

        var query = _db.Zones
            .AsNoTracking()
            .Include(z => z.AssignedAdmin)
            .AsQueryable();

        var parsedId = FrontendCompatController.ParseZoneId(id);
        if (parsedId.HasValue)
        {
            query = query.Where(z => z.Id == parsedId.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(z =>
                z.Name.ToLower().Contains(term) ||
                z.Code.ToLower().Contains(term) ||
                z.Location.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            if (Enum.TryParse<EntityStatus>(status, true, out var parsed))
            {
                query = query.Where(z => z.Status == parsed);
            }
        }

        var zones = await query
            .OrderBy(z => z.Id)
            .Select(z => new
            {
                id = z.Id.ToString(),
                code = z.Code,
                name = z.Name,
                location = z.Location,
                pincode = z.Pincode,
                description = z.Description,
                latitude = z.Latitude,
                longitude = z.Longitude,
                admin = z.AssignedAdmin != null ? z.AssignedAdmin.Name : "Unassigned",
                adminName = z.AssignedAdmin != null ? z.AssignedAdmin.Name : "Unassigned",
                adminEmail = z.AssignedAdmin != null ? z.AssignedAdmin.Email : null,
                status = z.Status == EntityStatus.Active ? "Active" : "Inactive",
                meterCount = z.Meters.Count(m => m.Status == EntityStatus.Active),
                totalMeters = z.Meters.Count,
                userCount = z.Users.Count(u => u.Role == UserRole.Customer),
                criticalAlerts = z.Alerts.Count(a => a.Severity == AlertSeverity.Critical && a.Status != AlertStatus.Resolved),
                monthlyConsumption = z.Meters
                    .SelectMany(m => m.Readings)
                    .Where(r => r.ReadingTimestamp >= DateTime.UtcNow.AddDays(-30))
                    .Sum(r => (decimal?)r.ReadingValue) ?? 0m
            })
            .ToListAsync(cancellationToken);

        if (jsonPage.HasValue)
        {
            return Ok(FrontendCompatController.ToJsonPage(zones, jsonPage.Value, jsonPerPage));
        }

        if (page.HasValue)
        {
            var p = Math.Max(1, page.Value);
            var ps = Math.Clamp(pageSize, 1, 100);
            return Ok(new
            {
                items = zones.Skip((p - 1) * ps).Take(ps).ToList(),
                totalCount = zones.Count,
                page = p,
                pageSize = ps,
                totalPages = (int)Math.Ceiling(zones.Count / (double)ps)
            });
        }

        return Ok(zones);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetZoneById(int id, CancellationToken cancellationToken)
    {
        var result = await _enterpriseAdminReadService.GetZoneByIdAsync(id, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Zone {id} was not found." })
            : Ok(result);
    }

    [Authorize(Roles = "enterprise")]
    [HttpPost]
    public async Task<IActionResult> CreateZone([FromBody] CreateZoneRequest request, CancellationToken cancellationToken)
    {
        var adminEmail = request.AdminEmail.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == adminEmail, cancellationToken))
        {
            return Conflict(new { message = $"A user with email '{request.AdminEmail}' already exists." });
        }

        if (await _db.Zones.AnyAsync(z => z.Code.ToLower() == request.Code.Trim().ToLower(), cancellationToken))
        {
            return Conflict(new { message = $"Zone code '{request.Code}' already exists." });
        }

        var zone = new Zone
        {
            Code = request.Code.Trim(),
            Name = request.Name.Trim(),
            Location = request.Location.Trim(),
            Pincode = request.Pincode.Trim(),
            Description = request.Description?.Trim() ?? string.Empty,
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            Status = EntityStatus.Active
        };
        _db.Zones.Add(zone);
        await _db.SaveChangesAsync(cancellationToken);

        var tempPassword = $"Mdms@{Random.Shared.Next(1000, 9999)}";
        var adminUser = new User
        {
            Name = request.AdminName.Trim(),
            Email = request.AdminEmail.Trim(),
            Phone = request.AdminPhone?.Trim() ?? "+91-98000-00000",
            Address = zone.Location,
            PasswordHash = PasswordHashing.Hash(tempPassword),
            Role = UserRole.ZoneAdmin,
            ZoneId = zone.Id,
            Status = EntityStatus.Active,
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.Users.Add(adminUser);
        await _db.SaveChangesAsync(cancellationToken);

        zone.AssignedAdminId = adminUser.Id;
        _db.ZoneSettings.Add(new ZoneSetting
        {
            ZoneId = zone.Id,
            HighConsumptionThreshold = 650m,
            LowConsumptionThreshold = 25m,
            AbnormalReadingFrequencyHours = 4,
            InactiveMeterDurationDays = 7,
            EmailEnabled = true,
            SmsEnabled = false
        });

        _db.UserNotificationPreferences.Add(new UserNotificationPreference
        {
            UserId = adminUser.Id,
            EmailEnabled = true,
            SmsEnabled = false
        });

        _db.MailMessages.Add(new MailMessage
        {
            To = adminUser.Email,
            Subject = "Your MDMS Zone Admin Account Credentials",
            Body = $"Hello {adminUser.Name},\n\nYour Zone Admin account for {zone.Name} has been created.\nLogin Email: {adminUser.Email}\nTemporary Password: {tempPassword}\n\nPlease sign in and change your password.",
            Link = "/login",
            Type = "credentials",
            CreatedAtUtc = DateTime.UtcNow
        });

        AddAuditLog("Create Zone", $"Zone:{zone.Code}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetZoneById), new { id = zone.Id }, new
        {
            id = zone.Id,
            code = zone.Code,
            name = zone.Name,
            location = zone.Location,
            pincode = zone.Pincode,
            description = zone.Description,
            latitude = zone.Latitude,
            longitude = zone.Longitude,
            adminName = adminUser.Name,
            status = "Active"
        });
    }

    [Authorize(Roles = "enterprise")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateZone(int id, [FromBody] UpdateZoneRequest request, CancellationToken cancellationToken)
    {
        var zone = await _db.Zones.FirstOrDefaultAsync(z => z.Id == id, cancellationToken);
        if (zone is null)
        {
            return NotFound(new { message = $"Zone {id} was not found." });
        }

        zone.Name = request.Name.Trim();
        zone.Location = request.Location.Trim();
        zone.Pincode = request.Pincode.Trim();
        zone.Description = request.Description?.Trim() ?? string.Empty;
        zone.Latitude = request.Latitude;
        zone.Longitude = request.Longitude;

        AddAuditLog("Edit Zone", $"Zone:{zone.Code}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { message = "Zone updated successfully." });
    }

    [Authorize(Roles = "enterprise")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateZoneStatus(int id, [FromBody] UpdateStatusRequest request, CancellationToken cancellationToken)
    {
        var zone = await _db.Zones
            .Include(z => z.Meters)
            .FirstOrDefaultAsync(z => z.Id == id, cancellationToken);

        if (zone is null)
        {
            return NotFound(new { message = $"Zone {id} was not found." });
        }

        var nextStatus = request.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)
            ? EntityStatus.Active
            : EntityStatus.Deactivated;

        zone.Status = nextStatus;
        var affectedMeters = zone.Meters.Count;

        AddAuditLog(
            nextStatus == EntityStatus.Active ? "Activate Zone" : "Deactivate Zone",
            $"Zone:{zone.Code} ({affectedMeters} meters)",
            AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new
        {
            id = zone.Id,
            status = nextStatus == EntityStatus.Active ? "Active" : "Inactive",
            affectedMetersCount = affectedMeters
        });
    }

    private void AddAuditLog(string action, string resource, AuditStatus status)
    {
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId);
        var actorName = User.FindFirstValue(ClaimTypes.Name) ?? "Enterprise Admin";
        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"AUD-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            Timestamp = DateTime.UtcNow,
            UserId = actorId > 0 ? actorId : null,
            UserName = actorName,
            Action = action,
            Resource = resource,
            Status = status
        });
    }
}
