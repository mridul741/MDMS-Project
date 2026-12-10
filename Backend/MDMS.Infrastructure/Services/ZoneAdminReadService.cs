using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Meters;
using MDMS.Application.DTOs.Zone;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class ZoneAdminReadService : IZoneAdminReadService
{
    private readonly MdmsDbContext _db;

    public ZoneAdminReadService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<ZoneDashboardDto?> GetDashboardAsync(int? zoneId, CancellationToken ct = default)
    {
        var zone = await ResolveZoneAsync(zoneId, ct);
        if (zone is null)
        {
            return null;
        }

        var meters = await _db.Meters
            .AsNoTracking()
            .Where(m => m.ZoneId == zone.Id)
            .ToListAsync(ct);

        var activeMetersCount = meters.Count(m => m.Status == EntityStatus.Active);
        var pendingAlertsCount = await _db.Alerts
            .AsNoTracking()
            .CountAsync(a => a.ZoneId == zone.Id && a.Status != AlertStatus.Resolved, ct);

        var zoneBills = await _db.Bills
            .AsNoTracking()
            .Where(b => b.Meter.ZoneId == zone.Id)
            .ToListAsync(ct);

        var today = DateTime.UtcNow.Date;
        var unpaidBills = zoneBills
            .Where(b => b.Status != BillStatus.Paid)
            .ToList();
        var pendingBills = unpaidBills
            .Where(b => b.DueDate.Date >= today)
            .ToList();
        var overdueBills = unpaidBills
            .Where(b => b.DueDate.Date < today)
            .ToList();
        var totalRevenue = await _db.Payments
            .AsNoTracking()
            .Where(p =>
                p.Bill.Meter.ZoneId == zone.Id &&
                p.Status == PaymentStatus.Success)
            .SumAsync(p => (decimal?)p.Amount, ct) ?? 0m;
        var pendingAmount = pendingBills.Sum(b => b.TotalAmount);
        var overdueAmount = overdueBills.Sum(b => b.TotalAmount) +
                            overdueBills.Count * BillingCalculator.LateFee;

        var latestMonth = zoneBills.MaxBy(b => b.BillingMonth)?.BillingMonth;
        var currentMonthAvgUsage = latestMonth.HasValue
            ? Math.Round(zoneBills.Where(b => b.BillingMonth == latestMonth.Value).Average(b => b.TotalAmount / 7.25m), 2)
            : 0m;
        var overallAvgUsage = zoneBills.Count > 0
            ? Math.Round(zoneBills.Average(b => b.TotalAmount / 7.25m), 2)
            : 0m;

        var featuredMeterId = meters.FirstOrDefault()?.Id;
        // One snapshot per day for the last ~6 weeks is all the weekly/monthly series need.
        var readings = featuredMeterId.HasValue
            ? await ReadingSnapshots.LastPerBucketAsync(
                _db,
                featuredMeterId.Value,
                DateTime.UtcNow.Date.AddDays(-40),
                DateTime.UtcNow,
                ReadingSnapshots.Bucket.Day,
                ct)
            : new List<MeterReading>();

        var weekSeries = BuildScaledDailySeries(readings, 7, Math.Max(1, activeMetersCount));
        var monthSeries = BuildScaledWeeklySeries(readings, Math.Max(1, activeMetersCount));

        return new ZoneDashboardDto(
            zone.Id,
            zone.Name,
            activeMetersCount,
            meters.Count,
            currentMonthAvgUsage,
            overallAvgUsage,
            pendingAlertsCount,
            totalRevenue,
            pendingBills.Count,
            pendingAmount,
            overdueBills.Count,
            overdueAmount,
            weekSeries,
            monthSeries);
    }

    public async Task<MetersListResponseDto> GetMetersAsync(
        string? scope,
        int? zoneId,
        string? search,
        string? status,
        int page,
        int pageSize,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        int? effectiveZoneId = zoneId;
        if (!effectiveZoneId.HasValue && string.Equals(scope, "zone", StringComparison.OrdinalIgnoreCase))
        {
            effectiveZoneId = (await ResolveZoneAsync(null, ct))?.Id;
        }

        var query = _db.Meters
            .AsNoTracking()
            .Include(m => m.Owner)
            .Include(m => m.Zone)
            .AsQueryable();

        if (effectiveZoneId.HasValue)
        {
            query = query.Where(m => m.ZoneId == effectiveZoneId.Value);
        }

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<EntityStatus>(status.Trim(), ignoreCase: true, out var parsedStatus))
        {
            query = query.Where(m => m.Status == parsedStatus);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(m =>
                m.MeterNumber.ToLower().Contains(term) ||
                m.Owner.Name.ToLower().Contains(term) ||
                m.Zone.Name.ToLower().Contains(term));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "meternumber" => desc ? query.OrderByDescending(m => m.MeterNumber) : query.OrderBy(m => m.MeterNumber),
            "owner" or "ownername" => desc ? query.OrderByDescending(m => m.Owner.Name) : query.OrderBy(m => m.Owner.Name),
            "zone" or "zonename" => desc ? query.OrderByDescending(m => m.Zone.Name) : query.OrderBy(m => m.Zone.Name),
            "status" => desc ? query.OrderByDescending(m => m.Status) : query.OrderBy(m => m.Status),
            "lastreading" => desc ? query.OrderByDescending(m => m.LastReading) : query.OrderBy(m => m.LastReading),
            _ => query.OrderBy(m => m.Id)
        };

        var totalCount = await query.CountAsync(ct);

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(m => new MeterListItemDto(
                m.Id,
                m.MeterNumber,
                m.OwnerId,
                m.Owner.Name,
                m.ZoneId,
                m.Zone.Name,
                m.Status.ToString(),
                m.LastReading,
                m.TariffCategory))
            .ToListAsync(ct);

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

        var consumptionByZone = rawZoneAverages
            .Select(x => new ChartPointDto(x.Label, Math.Round(x.AvgAmount / 7.25m, 2)))
            .ToList();

        return new MetersListResponseDto(
            new PagedResultDto<MeterListItemDto>(items, totalCount, page, pageSize),
            consumptionByZone);
    }

    public async Task<MeterDetailDto?> GetMeterByIdAsync(int meterId, CancellationToken ct = default)
    {
        var meter = await _db.Meters
            .AsNoTracking()
            .Include(m => m.Owner)
            .Include(m => m.Zone)
            .FirstOrDefaultAsync(m => m.Id == meterId, ct);

        if (meter is null)
        {
            return null;
        }

        var recent = await ReadingSnapshots.LatestAsync(_db, meterId, 15, null, null, ct);

        var usageSeries = new List<ChartPointDto>();
        for (int i = 1; i < recent.Count; i++)
        {
            var delta = Math.Max(0m, Math.Round(recent[i].ReadingValue - recent[i - 1].ReadingValue, 2));
            usageSeries.Add(new ChartPointDto(recent[i].ReadingTimestamp.ToString("dd MMM"), delta));
        }

        var rows = new List<MeterReadingRowDto>();
        for (int i = 0; i < recent.Count; i++)
        {
            var r = recent[i];
            var diff = i == 0 ? 0m : Math.Round(r.ReadingValue - recent[i - 1].ReadingValue, 2);
            rows.Add(new MeterReadingRowDto(r.ReadingTimestamp, r.ReadingValue, diff, r.Notes));
        }
        rows.Reverse();

        return new MeterDetailDto(
            meter.Id,
            meter.MeterNumber,
            meter.OwnerId,
            meter.Owner.Name,
            meter.ZoneId,
            meter.Zone.Name,
            meter.Address,
            meter.Status.ToString(),
            meter.InstalledDate,
            meter.TariffCategory,
            meter.LastReading,
            usageSeries,
            rows);
    }

    public async Task<PagedResultDto<CustomerListItemDto>> GetCustomersAsync(
        int? zoneId,
        string? search,
        int page,
        int pageSize,
        string? status = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var effectiveZoneId = zoneId ?? (await ResolveZoneAsync(null, ct))?.Id;

        var query = _db.Users
            .AsNoTracking()
            .Where(u => u.Role == UserRole.Customer);

        if (effectiveZoneId.HasValue)
        {
            query = query.Where(u => u.ZoneId == effectiveZoneId.Value);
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
                u.Email.ToLower().Contains(term) ||
                u.Phone.ToLower().Contains(term));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "name" => desc ? query.OrderByDescending(u => u.Name) : query.OrderBy(u => u.Name),
            "email" => desc ? query.OrderByDescending(u => u.Email) : query.OrderBy(u => u.Email),
            "status" => desc ? query.OrderByDescending(u => u.Status) : query.OrderBy(u => u.Status),
            "metercount" => desc ? query.OrderByDescending(u => u.Meters.Count) : query.OrderBy(u => u.Meters.Count),
            _ => query.OrderBy(u => u.Id)
        };

        var totalCount = await query.CountAsync(ct);

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(u => new CustomerListItemDto(
                u.Id,
                u.Name,
                u.Email,
                u.Phone,
                u.Meters.Count,
                u.Status.ToString()))
            .ToListAsync(ct);

        return new PagedResultDto<CustomerListItemDto>(items, totalCount, page, pageSize);
    }

    public async Task<CustomerDetailDto?> GetCustomerByIdAsync(int customerId, CancellationToken ct = default)
    {
        var customer = await _db.Users
            .AsNoTracking()
            .Include(u => u.Zone)
            .Include(u => u.Meters)
                .ThenInclude(m => m.Zone)
            .FirstOrDefaultAsync(u => u.Id == customerId && u.Role == UserRole.Customer, ct);

        if (customer is null)
        {
            return null;
        }

        var meters = customer.Meters
            .OrderBy(m => m.Id)
            .Select(m => new MeterListItemDto(
                m.Id,
                m.MeterNumber,
                customer.Id,
                customer.Name,
                m.ZoneId,
                m.Zone.Name,
                m.Status.ToString(),
                m.LastReading,
                m.TariffCategory))
            .ToList();

        return new CustomerDetailDto(
            customer.Id,
            customer.Name,
            customer.Email,
            customer.Phone,
            customer.ZoneId,
            customer.Zone?.Name ?? "Unassigned",
            customer.Status.ToString(),
            meters);
    }

    public async Task<PagedResultDto<AlertDto>> GetAlertsAsync(
        string? scope,
        int? zoneId,
        string? severity,
        string? status,
        int page,
        int pageSize,
        string? search = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 100);

        int? effectiveZoneId = zoneId;
        if (!effectiveZoneId.HasValue && string.Equals(scope, "zone", StringComparison.OrdinalIgnoreCase))
        {
            effectiveZoneId = (await ResolveZoneAsync(null, ct))?.Id;
        }

        var query = _db.Alerts
            .AsNoTracking()
            .Include(a => a.Zone)
            .Include(a => a.Meter)
            .AsQueryable();

        if (effectiveZoneId.HasValue)
        {
            query = query.Where(a => a.ZoneId == effectiveZoneId.Value);
        }

        // Accepts Critical/High/Medium/Low plus the legacy "Warning" (High+Medium) and "Info" (Low).
        if (AlertSeverities.ParseFilter(severity) is { } severities)
        {
            query = query.Where(a => severities.Contains(a.Severity));
        }

        if (!string.IsNullOrWhiteSpace(status) &&
            Enum.TryParse<AlertStatus>(status.Trim(), ignoreCase: true, out var parsedStatus))
        {
            query = query.Where(a => a.Status == parsedStatus);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(a =>
                a.Title.ToLower().Contains(term) ||
                a.Message.ToLower().Contains(term) ||
                (a.Meter != null && a.Meter.MeterNumber.ToLower().Contains(term)));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "severity" => desc ? query.OrderByDescending(a => a.Severity) : query.OrderBy(a => a.Severity),
            "status" => desc ? query.OrderByDescending(a => a.Status) : query.OrderBy(a => a.Status),
            "zone" => desc ? query.OrderByDescending(a => a.Zone.Name) : query.OrderBy(a => a.Zone.Name),
            "timestamp" => desc ? query.OrderByDescending(a => a.Timestamp) : query.OrderBy(a => a.Timestamp),
            _ => query.OrderByDescending(a => a.Timestamp)
        };

        var totalCount = await query.CountAsync(ct);

        var items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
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

        return new PagedResultDto<AlertDto>(items, totalCount, page, pageSize);
    }

    public async Task<ZoneSettingDto?> GetZoneSettingsAsync(int? zoneId, CancellationToken ct = default)
    {
        var zone = await ResolveZoneAsync(zoneId, ct);
        if (zone is null)
        {
            return null;
        }

        var setting = await _db.ZoneSettings
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.ZoneId == zone.Id, ct);

        if (setting is null)
        {
            return null;
        }

        return new ZoneSettingDto(
            zone.Id,
            zone.Name,
            setting.HighConsumptionThreshold,
            setting.LowConsumptionThreshold,
            setting.AbnormalReadingFrequencyHours,
            setting.InactiveMeterDurationDays,
            setting.EmailEnabled,
            setting.SmsEnabled);
    }

    private async Task<Zone?> ResolveZoneAsync(int? zoneId, CancellationToken ct)
    {
        if (zoneId.HasValue)
        {
            return await _db.Zones.AsNoTracking().FirstOrDefaultAsync(z => z.Id == zoneId.Value, ct);
        }

        return await _db.Zones.AsNoTracking().OrderBy(z => z.Id).FirstOrDefaultAsync(ct);
    }

    private static IReadOnlyList<ChartPointDto> BuildScaledDailySeries(
        List<MeterReading> readings,
        int days,
        int meterMultiplier)
    {
        var daily = readings
            .GroupBy(r => r.ReadingTimestamp.Date)
            .OrderBy(g => g.Key)
            .Select(g => new { Date = g.Key, Value = g.Last().ReadingValue })
            .TakeLast(days + 1)
            .ToList();

        var points = new List<ChartPointDto>();
        for (int i = 1; i < daily.Count; i++)
        {
            var delta = Math.Max(0m, daily[i].Value - daily[i - 1].Value);
            points.Add(new ChartPointDto(daily[i].Date.ToString("ddd"), Math.Round(delta * meterMultiplier, 2)));
        }
        return points;
    }

    private static IReadOnlyList<ChartPointDto> BuildScaledWeeklySeries(
        List<MeterReading> readings,
        int meterMultiplier)
    {
        var daily = readings
            .GroupBy(r => r.ReadingTimestamp.Date)
            .OrderBy(g => g.Key)
            .Select(g => new { Date = g.Key, Value = g.Last().ReadingValue })
            .TakeLast(36)
            .ToList();

        var deltas = new List<decimal>();
        for (int i = 1; i < daily.Count; i++)
        {
            deltas.Add(Math.Max(0m, daily[i].Value - daily[i - 1].Value));
        }

        var points = new List<ChartPointDto>();
        for (int w = 0; w < 5; w++)
        {
            var sum = deltas.Skip(w * 7).Take(7).Sum();
            points.Add(new ChartPointDto($"Week {w + 1}", Math.Round(sum * meterMultiplier, 2)));
        }
        return points;
    }
}
