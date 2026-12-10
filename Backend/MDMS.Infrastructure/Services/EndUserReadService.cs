using MDMS.Application.DTOs.Bills;
using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.EndUser;
using MDMS.Application.DTOs.Meters;
using MDMS.Application.DTOs.Notifications;
using MDMS.Application.DTOs.Settings;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class EndUserReadService : IEndUserReadService
{
    /// <summary>Most raw readings returned in a meter-readings table response.</summary>
    private const int MaxReadingRows = 500;

    private readonly MdmsDbContext _db;

    public EndUserReadService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<EndUserDashboardDto?> GetDashboardAsync(int? customerId, CancellationToken ct = default)
    {
        var customer = await ResolveCustomerAsync(customerId, ct);
        if (customer is null)
        {
            return null;
        }

        var primaryMeter = await _db.Meters
            .AsNoTracking()
            .Where(m => m.OwnerId == customer.Id)
            .OrderBy(m => m.Id)
            .FirstOrDefaultAsync(ct);

        if (primaryMeter is null)
        {
            return null;
        }

        // Bounded: daily snapshots for the week/month series plus hourly snapshots for the
        // last day, instead of the meter's entire (simulator-sized) history.
        var nowUtc = DateTime.UtcNow;
        var dailySnapshots = await ReadingSnapshots.LastPerBucketAsync(
            _db, primaryMeter.Id, nowUtc.Date.AddDays(-40), nowUtc, ReadingSnapshots.Bucket.Day, ct);
        var hourlySnapshots = await ReadingSnapshots.LastPerBucketAsync(
            _db, primaryMeter.Id, nowUtc.AddHours(-26), nowUtc, ReadingSnapshots.Bucket.Hour, ct);
        var readings = dailySnapshots
            .Concat(hourlySnapshots)
            .GroupBy(r => r.Id)
            .Select(g => g.First())
            .OrderBy(r => r.ReadingTimestamp)
            .ToList();

        var bills = await _db.Bills
            .AsNoTracking()
            .Where(b => b.CustomerId == customer.Id)
            .OrderByDescending(b => b.BillingMonth)
            .ToListAsync(ct);

        var latestBill = bills.FirstOrDefault();
        var lastPaidBill = bills.FirstOrDefault(b => b.Status == BillStatus.Paid);
        var lastSuccessfulPayment = await _db.Payments
            .AsNoTracking()
            .Where(p =>
                p.CustomerId == customer.Id &&
                p.Status == PaymentStatus.Success)
            .OrderByDescending(p => p.PaidAt)
            .Select(p => new { p.Amount, p.PaidAt })
            .FirstOrDefaultAsync(ct);
        var today = DateTime.UtcNow.Date;
        var latestBillOverdue = latestBill is not null &&
                                latestBill.Status != BillStatus.Paid &&
                                BillingCalculator.IsOverdue(latestBill.DueDate, today);
        var outstandingBalance = bills
            .Where(b => b.Status != BillStatus.Paid)
            .Sum(b => b.TotalAmount +
                      (BillingCalculator.IsOverdue(b.DueDate, today)
                          ? BillingCalculator.LateFee
                          : 0m));

        var lastSyncedUtc = readings.LastOrDefault()?.ReadingTimestamp ?? DateTime.UtcNow;

        var daySeries = BuildDaySeries(readings);
        var weekSeries = BuildWeekSeries(readings);
        var monthSeries = BuildMonthSeries(readings);
        var yearSeries = BuildYearSeries(bills);

        var currentConsumptionKwh = weekSeries.Sum(p => p.Value);

        return new EndUserDashboardDto(
            CustomerId: customer.Id,
            CustomerName: customer.Name,
            TodayDateUtc: DateTime.UtcNow.Date,
            ZoneName: customer.Zone?.Name ?? "Unassigned",
            LastSyncedUtc: lastSyncedUtc,
            SourceMeterId: primaryMeter.Id,
            SourceMeterNumber: primaryMeter.MeterNumber,
            CurrentConsumptionKwh: Math.Round(currentConsumptionKwh, 2),
            CurrentMonthBillAmount: latestBill is null
                ? 0m
                : latestBill.TotalAmount +
                  (latestBillOverdue ? BillingCalculator.LateFee : 0m),
            CurrentMonthDueDate: latestBill?.DueDate,
            OutstandingBalance: Math.Round(outstandingBalance, 2),
            LastPaymentAmount: lastSuccessfulPayment?.Amount ?? lastPaidBill?.TotalAmount,
            LastPaymentDate: lastSuccessfulPayment?.PaidAt ?? lastPaidBill?.PaidOnDate,
            DaySeries: daySeries,
            WeekSeries: weekSeries,
            MonthSeries: monthSeries,
            YearSeries: yearSeries);
    }

    public async Task<PagedResultDto<BillSummaryDto>> GetBillsAsync(
        int? customerId,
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

        var customer = await ResolveCustomerAsync(customerId, ct);
        if (customer is null)
        {
            return new PagedResultDto<BillSummaryDto>(Array.Empty<BillSummaryDto>(), 0, page, pageSize);
        }

        var query = _db.Bills
            .AsNoTracking()
            .Include(b => b.Meter)
            .Where(b => b.CustomerId == customer.Id);

        var today = DateTime.UtcNow.Date;
        if (string.Equals(status, BillStatus.Overdue.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(b =>
                b.Status == BillStatus.Overdue ||
                (b.Status != BillStatus.Paid && b.DueDate.Date < today));
        }
        else if (string.Equals(status, BillStatus.Pending.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(b =>
                b.Status == BillStatus.Pending && b.DueDate.Date >= today);
        }
        else if (string.Equals(status, BillStatus.Paid.ToString(), StringComparison.OrdinalIgnoreCase))
        {
            query = query.Where(b => b.Status == BillStatus.Paid);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            query = query.Where(b => b.Meter.MeterNumber.ToLower().Contains(term));
        }

        var desc = string.Equals(sortDir, "desc", StringComparison.OrdinalIgnoreCase);
        query = (sortBy?.Trim().ToLowerInvariant()) switch
        {
            "amount" or "totalamount" => desc ? query.OrderByDescending(b => b.TotalAmount) : query.OrderBy(b => b.TotalAmount),
            "duedate" => desc ? query.OrderByDescending(b => b.DueDate) : query.OrderBy(b => b.DueDate),
            "status" => desc ? query.OrderByDescending(b => b.Status) : query.OrderBy(b => b.Status),
            "month" or "billingmonth" => desc ? query.OrderByDescending(b => b.BillingMonth) : query.OrderBy(b => b.BillingMonth),
            _ => query.OrderByDescending(b => b.BillingMonth)
        };

        var totalCount = await query.CountAsync(ct);

        var billRows = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(b => new
            {
                b.Id,
                b.MeterId,
                MeterNumber = b.Meter.MeterNumber,
                b.BillingMonth,
                b.TotalAmount,
                b.DueDate,
                b.Status,
                b.PaidOnDate
            })
            .ToListAsync(ct);

        var items = billRows.Select(b =>
        {
            var overdue = b.Status != BillStatus.Paid &&
                          BillingCalculator.IsOverdue(b.DueDate, today);
            return new BillSummaryDto(
                b.Id,
                b.MeterId,
                b.MeterNumber,
                b.BillingMonth,
                b.TotalAmount + (overdue ? BillingCalculator.LateFee : 0m),
                b.DueDate,
                overdue ? BillStatus.Overdue.ToString() : b.Status.ToString(),
                b.PaidOnDate);
        }).ToList();

        return new PagedResultDto<BillSummaryDto>(items, totalCount, page, pageSize);
    }

    public async Task<BillDetailDto?> GetBillByIdAsync(int billId, CancellationToken ct = default)
    {
        var bill = await _db.Bills
            .AsNoTracking()
            .Include(b => b.Customer)
                .ThenInclude(c => c.Zone)
            .Include(b => b.Meter)
            .Include(b => b.BillDays)
            .FirstOrDefaultAsync(b => b.Id == billId, ct);

        if (bill is null)
        {
            return null;
        }

        var days = bill.BillDays
            .OrderBy(d => d.Date)
            .Select(d => new BillDayDto(d.Date, d.Reading, d.ConsumptionKwh, d.Cost))
            .ToList();

        var unitsConsumed = days.Sum(d => d.ConsumptionKwh);
        var overdue = bill.Status != BillStatus.Paid &&
                      BillingCalculator.IsOverdue(bill.DueDate, DateTime.UtcNow.Date);
        var breakdown = BillingCalculator.Calculate(unitsConsumed, overdue);

        return new BillDetailDto(
            bill.Id,
            bill.CustomerId,
            bill.Customer.Name,
            bill.Customer.Zone?.Name ?? "Unassigned",
            bill.MeterId,
            bill.Meter.MeterNumber,
            bill.BillingMonth,
            breakdown.TotalAmount,
            bill.DueDate,
            overdue ? BillStatus.Overdue.ToString() : bill.Status.ToString(),
            bill.PaidOnDate,
            breakdown.EnergyCharge,
            breakdown.FixedCharge,
            breakdown.ElectricityTax,
            breakdown.LateFee,
            days);
    }

    public async Task<MeterReadingsResponseDto?> GetMeterReadingsAsync(
        int meterId,
        string range,
        DateTime? startDate,
        DateTime? endDate,
        CancellationToken ct = default)
    {
        var meter = await _db.Meters
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == meterId, ct);

        if (meter is null)
        {
            return null;
        }

        var normalizedRange = string.IsNullOrWhiteSpace(range) ? "Week" : range.Trim();
        var latestTs = await _db.MeterReadings
            .AsNoTracking()
            .Where(r => r.MeterId == meterId)
            .MaxAsync(r => (DateTime?)r.ReadingTimestamp, ct) ?? DateTime.UtcNow;

        var effectiveEnd = endDate?.ToUniversalTime() ?? latestTs;
        var isDay = normalizedRange.Equals("Day", StringComparison.OrdinalIgnoreCase);
        var defaultDays = isDay ? 1
            : normalizedRange.Equals("Month", StringComparison.OrdinalIgnoreCase) ? 30
            : 7;
        var effectiveStart = startDate?.ToUniversalTime() ?? effectiveEnd.AddDays(-defaultDays);
        var periodSpan = effectiveEnd - effectiveStart;
        var prevStart = effectiveStart - periodSpan;

        // Chart series: one snapshot per hour (Day) or per day (Week/Month), so the number of
        // points is bounded by the window (max ~24 or ~31) regardless of reading frequency.
        var bucket = isDay ? ReadingSnapshots.Bucket.Hour : ReadingSnapshots.Bucket.Day;
        var currentSnapshots = await ReadingSnapshots.LastPerBucketAsync(
            _db, meterId, effectiveStart, effectiveEnd, bucket, ct);
        var previousSnapshots = (await ReadingSnapshots.LastPerBucketAsync(
                _db, meterId, prevStart, effectiveStart, bucket, ct))
            .Where(r => r.ReadingTimestamp < effectiveStart)
            .ToList();

        var currentSeries = BuildReadingDeltaSeries(currentSnapshots, normalizedRange);
        var previousSeries = BuildReadingDeltaSeries(previousSnapshots, normalizedRange);

        // Table rows: the latest raw readings in the window (capped), newest first.
        var currentReadings = await ReadingSnapshots.LatestAsync(
            _db, meterId, MaxReadingRows, effectiveStart, effectiveEnd, ct);
        var rows = new List<MeterReadingRowDto>();
        for (int i = 0; i < currentReadings.Count; i++)
        {
            var r = currentReadings[i];
            decimal diff = i == 0
                ? 0m
                : Math.Round(r.ReadingValue - currentReadings[i - 1].ReadingValue, 4);
            rows.Add(new MeterReadingRowDto(r.ReadingTimestamp, r.ReadingValue, diff, r.Notes));
        }
        rows.Reverse();

        return new MeterReadingsResponseDto(
            meter.Id,
            meter.MeterNumber,
            normalizedRange,
            effectiveStart,
            effectiveEnd,
            currentSeries,
            previousSeries,
            rows);
    }

    public async Task<IReadOnlyList<NotificationDto>> GetNotificationsAsync(
        int? userId,
        bool unreadOnly,
        CancellationToken ct = default)
    {
        var user = await ResolveCustomerAsync(userId, ct);
        if (user is null)
        {
            return Array.Empty<NotificationDto>();
        }

        var query = _db.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == user.Id);

        if (unreadOnly)
        {
            query = query.Where(n => !n.IsRead);
        }

        return await query
            .OrderByDescending(n => n.Timestamp)
            .Select(n => new NotificationDto(
                n.Id,
                n.Category.ToString(),
                n.Title,
                n.Message,
                n.IsRead,
                n.Timestamp,
                n.AlertId))
            .ToListAsync(ct);
    }

    public async Task<UserProfileDto?> GetProfileAsync(int? userId, CancellationToken ct = default)
    {
        User? user;
        if (userId.HasValue)
        {
            user = await _db.Users
                .AsNoTracking()
                .Include(u => u.Zone)
                .Include(u => u.NotificationPreference)
                .FirstOrDefaultAsync(u => u.Id == userId.Value, ct);
        }
        else
        {
            user = await _db.Users
                .AsNoTracking()
                .Include(u => u.Zone)
                .Include(u => u.NotificationPreference)
                .Where(u => u.Role == UserRole.Customer)
                .OrderBy(u => u.Id)
                .FirstOrDefaultAsync(ct);
        }

        if (user is null)
        {
            return null;
        }

        return new UserProfileDto(
            user.Id,
            user.Name,
            user.Email,
            user.Phone,
            user.Role.ToString(),
            user.Zone?.Name,
            user.NotificationPreference?.EmailEnabled ?? true,
            user.NotificationPreference?.SmsEnabled ?? false);
    }

    private async Task<User?> ResolveCustomerAsync(int? customerId, CancellationToken ct)
    {
        if (customerId.HasValue)
        {
            return await _db.Users
                .AsNoTracking()
                .Include(u => u.Zone)
                .FirstOrDefaultAsync(u => u.Id == customerId.Value, ct);
        }

        return await _db.Users
            .AsNoTracking()
            .Include(u => u.Zone)
            .Where(u => u.Role == UserRole.Customer)
            .OrderBy(u => u.Id)
            .FirstOrDefaultAsync(ct);
    }

    private static IReadOnlyList<ChartPointDto> BuildDaySeries(List<MeterReading> readings)
    {
        var hourly = readings.TakeLast(25).ToList();
        var points = new List<ChartPointDto>();
        for (int i = 1; i < hourly.Count && points.Count < 24; i++)
        {
            var delta = Math.Max(0m, Math.Round(hourly[i].ReadingValue - hourly[i - 1].ReadingValue, 2));
            points.Add(new ChartPointDto(hourly[i].ReadingTimestamp.ToString("HH:00"), delta));
        }

        while (points.Count < 24)
        {
            points.Add(new ChartPointDto($"{points.Count:D2}:00", 0m));
        }

        return points;
    }

    private static IReadOnlyList<ChartPointDto> BuildWeekSeries(List<MeterReading> readings)
    {
        var daily = readings
            .GroupBy(r => r.ReadingTimestamp.Date)
            .OrderBy(g => g.Key)
            .Select(g => new { Date = g.Key, Value = g.Last().ReadingValue })
            .TakeLast(8)
            .ToList();

        var points = new List<ChartPointDto>();
        for (int i = 1; i < daily.Count; i++)
        {
            var delta = Math.Max(0m, Math.Round(daily[i].Value - daily[i - 1].Value, 2));
            points.Add(new ChartPointDto(daily[i].Date.ToString("ddd"), delta));
        }

        return points;
    }

    private static IReadOnlyList<ChartPointDto> BuildMonthSeries(List<MeterReading> readings)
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
            deltas.Add(Math.Max(0m, Math.Round(daily[i].Value - daily[i - 1].Value, 2)));
        }

        var points = new List<ChartPointDto>();
        for (int week = 0; week < 5; week++)
        {
            var slice = deltas.Skip(week * 7).Take(7).Sum();
            points.Add(new ChartPointDto($"Week {week + 1}", Math.Round(slice, 2)));
        }

        return points;
    }

    private static IReadOnlyList<ChartPointDto> BuildYearSeries(List<Bill> bills)
    {
        return bills
            .OrderBy(b => b.BillingMonth)
            .TakeLast(12)
            .Select(b => new ChartPointDto(
                b.BillingMonth.ToString("MMM yy"),
                Math.Round(b.TotalAmount / 7.25m, 2)))
            .ToList();
    }

    private static IReadOnlyList<ChartPointDto> BuildReadingDeltaSeries(List<MeterReading> readings, string range)
    {
        if (readings.Count < 2)
        {
            return Array.Empty<ChartPointDto>();
        }

        var points = new List<ChartPointDto>();
        var format = range.Equals("Day", StringComparison.OrdinalIgnoreCase) ? "HH:00" : "dd MMM";
        for (int i = 1; i < readings.Count; i++)
        {
            var delta = Math.Max(0m, Math.Round(readings[i].ReadingValue - readings[i - 1].ReadingValue, 2));
            points.Add(new ChartPointDto(readings[i].ReadingTimestamp.ToString(format), delta));
        }
        return points;
    }
}
