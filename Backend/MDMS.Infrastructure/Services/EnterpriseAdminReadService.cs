using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Enterprise;
using MDMS.Application.DTOs.Zone;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class EnterpriseAdminReadService : IEnterpriseAdminReadService
{
    private readonly MdmsDbContext _db;

    public EnterpriseAdminReadService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<EnterpriseDashboardDto> GetDashboardAsync(CancellationToken ct = default)
    {
        var totalZones = await _db.Zones.AsNoTracking().CountAsync(ct);
        var totalMeters = await _db.Meters.AsNoTracking().CountAsync(ct);
        var criticalAlertsCount = await _db.Alerts
            .AsNoTracking()
            .CountAsync(a => a.Severity == AlertSeverity.Critical && a.Status != AlertStatus.Resolved, ct);

        var rawZoneAverages = await _db.Bills
            .AsNoTracking()
            .GroupBy(b => b.Meter.Zone.Name)
            .Select(g => new
            {
                Label = g.Key,
                AvgAmount = g.Average(b => b.TotalAmount)
            })
            .OrderBy(x => x.Label)
            .ToListAsync(ct);

        var avgConsumptionPerZone = rawZoneAverages
            .Select(x => new ChartPointDto(x.Label, Math.Round(x.AvgAmount / 7.25m, 2)))
            .ToList();

        var recentCriticalAlerts = await _db.Alerts
            .AsNoTracking()
            .Include(a => a.Zone)
            .Include(a => a.Meter)
            .Where(a => a.Severity == AlertSeverity.Critical)
            .OrderByDescending(a => a.Timestamp)
            .Take(5)
            .Select(a => new AlertDto(
                a.Id,
                a.ZoneId,
                a.Zone.Name,
                a.MeterId,
                a.Meter != null ? a.Meter.MeterNumber : null,
                a.Title,
                a.Message,
                a.Type,
                a.Severity.ToString(),
                a.Status.ToString(),
                a.Timestamp,
                a.Rule,
                a.CustomerId,
                a.Value,
                a.Threshold,
                a.AcknowledgedAt,
                a.AcknowledgedBy,
                a.ResolvedAt,
                a.ResolvedBy))
            .ToListAsync(ct);

        return new EnterpriseDashboardDto(
            totalZones,
            totalMeters,
            criticalAlertsCount,
            avgConsumptionPerZone,
            recentCriticalAlerts);
    }

    public async Task<IReadOnlyList<ZoneSummaryDto>> GetZonesAsync(
        string? search = null,
        string? status = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        var query = _db.Zones
            .AsNoTracking()
            .Include(z => z.AssignedAdmin)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<EntityStatus>(status.Trim(), ignoreCase: true, out var parsedStatus))
        {
            query = query.Where(z => z.Status == parsedStatus);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(z =>
                z.Name.ToLower().Contains(term) ||
                z.Location.ToLower().Contains(term) ||
                z.Code.ToLower().Contains(term));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "name" => desc ? query.OrderByDescending(z => z.Name) : query.OrderBy(z => z.Name),
            "location" => desc ? query.OrderByDescending(z => z.Location) : query.OrderBy(z => z.Location),
            "status" => desc ? query.OrderByDescending(z => z.Status) : query.OrderBy(z => z.Status),
            "totalmeters" => desc ? query.OrderByDescending(z => z.Meters.Count) : query.OrderBy(z => z.Meters.Count),
            _ => query.OrderBy(z => z.Id)
        };

        return await query
            .Select(z => new ZoneSummaryDto(
                z.Id,
                z.Code,
                z.Name,
                z.Location,
                z.Pincode,
                z.Description,
                z.AssignedAdminId,
                z.AssignedAdmin != null ? z.AssignedAdmin.Name : "Unassigned",
                z.Meters.Count,
                z.Status.ToString()))
            .ToListAsync(ct);
    }

    public async Task<ZoneDetailDto?> GetZoneByIdAsync(int zoneId, CancellationToken ct = default)
    {
        var zone = await _db.Zones
            .AsNoTracking()
            .Include(z => z.AssignedAdmin)
            .Include(z => z.Meters)
                .ThenInclude(m => m.Owner)
            .Include(z => z.Users)
            .FirstOrDefaultAsync(z => z.Id == zoneId, ct);

        if (zone is null)
        {
            return null;
        }

        var summary = new ZoneSummaryDto(
            zone.Id,
            zone.Code,
            zone.Name,
            zone.Location,
            zone.Pincode,
            zone.Description,
            zone.AssignedAdminId,
            zone.AssignedAdmin?.Name ?? "Unassigned",
            zone.Meters.Count,
            zone.Status.ToString());

        var meters = zone.Meters
            .OrderBy(m => m.Id)
            .Select(m => new MeterListItemDto(
                m.Id,
                m.MeterNumber,
                m.OwnerId,
                m.Owner.Name,
                zone.Id,
                zone.Name,
                m.Status.ToString(),
                m.LastReading,
                m.TariffCategory))
            .ToList();

        var users = zone.Users
            .OrderBy(u => u.Role)
            .ThenBy(u => u.Id)
            .Select(u => new EnterpriseUserItemDto(
                u.Id,
                u.Name,
                u.Email,
                u.Role.ToString(),
                u.ZoneId,
                zone.Name,
                u.Status.ToString()))
            .ToList();

        return new ZoneDetailDto(summary, meters, users);
    }

    public async Task<EnterpriseUsersResponseDto> GetUsersAsync(
        int? year,
        string? search = null,
        string? role = null,
        string? status = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        var query = _db.Users
            .AsNoTracking()
            .Include(u => u.Zone)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(role) &&
            Enum.TryParse<UserRole>(role.Trim(), ignoreCase: true, out var parsedRole))
        {
            query = query.Where(u => u.Role == parsedRole);
        }

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<EntityStatus>(status.Trim(), ignoreCase: true, out var parsedStatus))
        {
            query = query.Where(u => u.Status == parsedStatus);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(u =>
                u.Name.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "name" => desc ? query.OrderByDescending(u => u.Name) : query.OrderBy(u => u.Name),
            "email" => desc ? query.OrderByDescending(u => u.Email) : query.OrderBy(u => u.Email),
            "role" => desc ? query.OrderByDescending(u => u.Role) : query.OrderBy(u => u.Role),
            "status" => desc ? query.OrderByDescending(u => u.Status) : query.OrderBy(u => u.Status),
            _ => query.OrderBy(u => u.Id)
        };

        var users = await query.ToListAsync(ct);

        var selectedYear = year ?? DateTime.UtcNow.Year;

        var admins = users
            .Where(u => u.Role is UserRole.EnterpriseAdmin or UserRole.ZoneAdmin)
            .Select(u => new EnterpriseUserItemDto(
                u.Id,
                u.Name,
                u.Email,
                u.Role.ToString(),
                u.ZoneId,
                u.Zone?.Name ?? "All Zones",
                u.Status.ToString()))
            .ToList();

        var consumers = users
            .Where(u => u.Role == UserRole.Customer)
            .Select(u => new EnterpriseUserItemDto(
                u.Id,
                u.Name,
                u.Email,
                u.Role.ToString(),
                u.ZoneId,
                u.Zone?.Name ?? "Unassigned",
                u.Status.ToString()))
            .ToList();

        var yearUsers = users.Where(u => u.CreatedAtUtc.Year <= selectedYear).ToList();
        var activeCount = yearUsers.Count(u => u.Status == EntityStatus.Active);
        var deactivatedCount = yearUsers.Count(u => u.Status == EntityStatus.Deactivated);

        return new EnterpriseUsersResponseDto(
            admins,
            consumers,
            activeCount,
            deactivatedCount,
            selectedYear);
    }

    public async Task<PagedResultDto<AuditLogDto>> GetAuditLogsAsync(
        string? user,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        int page,
        int pageSize,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.AuditLogs.AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(user))
        {
            var term = user.Trim().ToLowerInvariant();
            query = query.Where(l =>
                l.UserName.ToLower().Contains(term) ||
                l.Action.ToLower().Contains(term) ||
                l.Resource.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<AuditStatus>(status.Trim(), ignoreCase: true, out var parsedStatus))
        {
            query = query.Where(l => l.Status == parsedStatus);
        }

        if (fromDate.HasValue)
        {
            var fromUtc = fromDate.Value.ToUniversalTime();
            query = query.Where(l => l.Timestamp >= fromUtc);
        }

        if (toDate.HasValue)
        {
            var toUtc = toDate.Value.ToUniversalTime();
            query = query.Where(l => l.Timestamp <= toUtc);
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "user" or "username" => desc ? query.OrderByDescending(l => l.UserName) : query.OrderBy(l => l.UserName),
            "action" => desc ? query.OrderByDescending(l => l.Action) : query.OrderBy(l => l.Action),
            "status" => desc ? query.OrderByDescending(l => l.Status) : query.OrderBy(l => l.Status),
            "timestamp" => desc ? query.OrderByDescending(l => l.Timestamp) : query.OrderBy(l => l.Timestamp),
            _ => query.OrderByDescending(l => l.Timestamp)
        };

        var totalCount = await query.CountAsync(ct);

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(l => new AuditLogDto(
                l.Id,
                l.LogCode,
                l.Timestamp,
                l.UserId,
                l.UserName,
                l.Action,
                l.Resource,
                l.Status.ToString()))
            .ToListAsync(ct);

        return new PagedResultDto<AuditLogDto>(items, totalCount, page, pageSize);
    }

    public async Task<EnterpriseSettingDto?> GetEnterpriseSettingsAsync(CancellationToken ct = default)
    {
        var setting = await _db.EnterpriseSettings
            .AsNoTracking()
            .OrderBy(s => s.Id)
            .FirstOrDefaultAsync(ct);
        if (setting is null)
        {
            return null;
        }

        return new EnterpriseSettingDto(
            setting.DataRetentionDays,
            setting.AutoLogoutMinutes,
            setting.AuditLogRetentionDays,
            setting.TimeZone,
            setting.DefaultLanguage,
            setting.Currency,
            setting.DefaultEmailNotifications,
            setting.DefaultSmsNotifications,
            setting.DateFormat);
    }
}
