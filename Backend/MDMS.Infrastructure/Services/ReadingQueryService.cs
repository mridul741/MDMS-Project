using MDMS.Application.DTOs.Readings;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Aggregated, time-bounded reads over cumulative meter readings. All heavy lifting runs in
/// PostgreSQL and uses the (MeterId, ReadingTimestamp) index, so cost depends on the window
/// requested rather than on the total size of the readings table.
/// </summary>
public sealed class ReadingQueryService : IReadingQueryService
{
    /// <summary>A meter counts as "reporting" if it sent a reading within this period.</summary>
    private static readonly TimeSpan ReportingWindow = TimeSpan.FromMinutes(15);

    private readonly MdmsDbContext _db;

    public ReadingQueryService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<IReadOnlyList<HourlyConsumptionDto>> GetHourlyConsumptionAsync(
        ReadingScope scope,
        DateTime fromUtc,
        DateTime toUtc,
        bool groupByZone,
        CancellationToken ct = default)
    {
        fromUtc = TruncateToHour(fromUtc);
        if (toUtc <= fromUtc)
        {
            throw new ArgumentException("'to' must be after 'from'.");
        }

        if (toUtc - fromUtc > IReadingQueryService.MaxHourlyWindow)
        {
            throw new ArgumentException(
                $"The requested window is too large; at most {IReadingQueryService.MaxHourlyWindow.TotalDays:0} days are allowed.");
        }

        var meters = await ApplyScope(_db.Meters.AsNoTracking(), scope)
            .Select(m => new { m.Id, m.OwnerId, m.ZoneId })
            .ToDictionaryAsync(m => m.Id, ct);
        if (meters.Count == 0)
        {
            return Array.Empty<HourlyConsumptionDto>();
        }

        var meterIds = meters.Keys.ToArray();

        // Consumption for an hour = highest register value in the hour minus the value just
        // before it (the previous hour's highest value, or the last reading before the window).
        // If that previous value is more than 2 hours older (meter offline / seeded daily
        // snapshot), only the in-hour movement is counted so a long gap does not show up as
        // one huge bar.
        var buckets = await _db.Database.SqlQuery<HourBucketRow>($"""
            SELECT b."MeterId",
                   b."HourStart",
                   GREATEST(0, b."MaxValue" - CASE
                       WHEN b."PrevHour" IS NOT NULL AND b."HourStart" - b."PrevHour" <= INTERVAL '2 hours'
                           THEN b."PrevMax"
                       WHEN b."PrevHour" IS NULL AND base."BaseAt" IS NOT NULL
                            AND b."HourStart" - base."BaseAt" <= INTERVAL '2 hours'
                           THEN base."BaseValue"
                       ELSE b."MinValue"
                   END) AS "Kwh"
            FROM (
                SELECT h."MeterId", h."HourStart", h."MaxValue", h."MinValue",
                       LAG(h."HourStart") OVER w AS "PrevHour",
                       LAG(h."MaxValue") OVER w AS "PrevMax"
                FROM (
                    SELECT r."MeterId",
                           date_trunc('hour', r."ReadingTimestamp" AT TIME ZONE 'UTC') AS "HourStart",
                           MAX(r."ReadingValue") AS "MaxValue",
                           MIN(r."ReadingValue") AS "MinValue"
                    FROM "MeterReadings" r
                    WHERE r."MeterId" = ANY({meterIds})
                      AND r."ReadingTimestamp" >= {fromUtc}
                      AND r."ReadingTimestamp" < {toUtc}
                    GROUP BY r."MeterId", 2
                ) h
                WINDOW w AS (PARTITION BY h."MeterId" ORDER BY h."HourStart")
            ) b
            LEFT JOIN LATERAL (
                SELECT r2."ReadingValue" AS "BaseValue",
                       r2."ReadingTimestamp" AT TIME ZONE 'UTC' AS "BaseAt"
                FROM "MeterReadings" r2
                WHERE r2."MeterId" = b."MeterId" AND r2."ReadingTimestamp" < {fromUtc}
                ORDER BY r2."ReadingTimestamp" DESC
                LIMIT 1
            ) base ON b."PrevHour" IS NULL
            ORDER BY b."HourStart", b."MeterId"
            """).ToListAsync(ct);

        if (groupByZone)
        {
            return buckets
                .GroupBy(b => (meters[b.MeterId].ZoneId, b.HourStart))
                .OrderBy(g => g.Key.HourStart)
                .ThenBy(g => g.Key.ZoneId)
                .Select(g => new HourlyConsumptionDto(
                    null,
                    null,
                    g.Key.ZoneId,
                    AsUtc(g.Key.HourStart),
                    Math.Round(g.Sum(b => b.Kwh), 4)))
                .ToList();
        }

        return buckets
            .Select(b => new HourlyConsumptionDto(
                b.MeterId,
                meters[b.MeterId].OwnerId,
                meters[b.MeterId].ZoneId,
                AsUtc(b.HourStart),
                Math.Round(b.Kwh, 4)))
            .ToList();
    }

    public async Task<IReadOnlyList<ZoneConsumptionDto>> GetZoneConsumptionAsync(
        ReadingScope scope,
        CancellationToken ct = default)
    {
        var zonesQuery = _db.Zones.AsNoTracking();
        if (scope.ZoneId.HasValue)
        {
            zonesQuery = zonesQuery.Where(z => z.Id == scope.ZoneId.Value);
        }

        var zones = await zonesQuery.OrderBy(z => z.Id).Select(z => new { z.Id, z.Name }).ToListAsync(ct);
        var meters = await ApplyScope(_db.Meters.AsNoTracking(), scope)
            .Select(m => new { m.Id, m.ZoneId })
            .ToDictionaryAsync(m => m.Id, m => m.ZoneId, ct);

        var totals = zones.ToDictionary(z => z.Id, _ => (Daily: 0m, Weekly: 0m, Monthly: 0m));
        if (meters.Count > 0)
        {
            var meterIds = meters.Keys.ToArray();
            // Anchor report windows to the newest available reading. Demo and intermittently
            // connected meters may not report today; using the wall clock would make their
            // daily, weekly, and monthly consumption appear as zero despite having readings.
            var windowEnd = await _db.MeterReadings.AsNoTracking()
                .Where(r => meterIds.Contains(r.MeterId))
                .MaxAsync(r => (DateTime?)r.ReadingTimestamp, ct) ?? DateTime.UtcNow;
            var dayAgo = windowEnd.AddDays(-1);
            var weekAgo = windowEnd.AddDays(-7);
            var monthAgo = windowEnd.AddDays(-30);

            // Per meter: latest value, value at each window start, and the first value inside
            // each window (used when the meter has no reading before the window started).
            // Every sub-select is a single index lookup.
            var rows = await _db.Database.SqlQuery<WindowValuesRow>($"""
                SELECT m."Id" AS "MeterId",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id"
                        ORDER BY r."ReadingTimestamp" DESC LIMIT 1) AS "Latest",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" <= {dayAgo}
                        ORDER BY r."ReadingTimestamp" DESC LIMIT 1) AS "AtDay",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" > {dayAgo}
                        ORDER BY r."ReadingTimestamp" LIMIT 1) AS "FirstInDay",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" <= {weekAgo}
                        ORDER BY r."ReadingTimestamp" DESC LIMIT 1) AS "AtWeek",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" > {weekAgo}
                        ORDER BY r."ReadingTimestamp" LIMIT 1) AS "FirstInWeek",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" <= {monthAgo}
                        ORDER BY r."ReadingTimestamp" DESC LIMIT 1) AS "AtMonth",
                       (SELECT r."ReadingValue" FROM "MeterReadings" r WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" > {monthAgo}
                        ORDER BY r."ReadingTimestamp" LIMIT 1) AS "FirstInMonth"
                FROM "Meters" m
                WHERE m."Id" = ANY({meterIds})
                """).ToListAsync(ct);

            foreach (var row in rows)
            {
                if (row.Latest is null || !totals.TryGetValue(meters[row.MeterId], out var zoneTotal))
                {
                    continue;
                }

                var latest = row.Latest.Value;
                totals[meters[row.MeterId]] = (
                    zoneTotal.Daily + Used(latest, row.AtDay ?? row.FirstInDay),
                    zoneTotal.Weekly + Used(latest, row.AtWeek ?? row.FirstInWeek),
                    zoneTotal.Monthly + Used(latest, row.AtMonth ?? row.FirstInMonth));
            }
        }

        return zones
            .Select(z => new ZoneConsumptionDto(
                z.Id,
                z.Name,
                Math.Round(totals[z.Id].Daily, 2),
                Math.Round(totals[z.Id].Weekly, 2),
                Math.Round(totals[z.Id].Monthly, 2)))
            .ToList();
    }

    public async Task<ReadingStatusDto> GetStatusAsync(ReadingScope scope, CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var latestPerMeter = await ApplyScope(_db.Meters.AsNoTracking(), scope)
            .Where(m => m.Status == EntityStatus.Active)
            .Select(m => m.Readings.Max(r => (DateTime?)r.ReadingTimestamp))
            .ToListAsync(ct);

        var latest = latestPerMeter.Max();
        var reporting = latestPerMeter.Count(ts => ts.HasValue && ts.Value >= now - ReportingWindow);

        return new ReadingStatusDto(
            latest.HasValue ? AsUtc(latest.Value) : null,
            latestPerMeter.Count,
            reporting,
            now);
    }

    private static IQueryable<Meter> ApplyScope(IQueryable<Meter> meters, ReadingScope scope)
    {
        if (scope.ZoneId.HasValue)
        {
            meters = meters.Where(m => m.ZoneId == scope.ZoneId.Value);
        }

        if (scope.OwnerId.HasValue)
        {
            meters = meters.Where(m => m.OwnerId == scope.OwnerId.Value);
        }

        if (scope.MeterId.HasValue)
        {
            meters = meters.Where(m => m.Id == scope.MeterId.Value);
        }

        return meters;
    }

    private static decimal Used(decimal latest, decimal? start) =>
        start.HasValue ? Math.Max(0m, latest - start.Value) : 0m;

    private static DateTime TruncateToHour(DateTime value)
    {
        var utc = value.Kind == DateTimeKind.Local
            ? value.ToUniversalTime()
            : DateTime.SpecifyKind(value, DateTimeKind.Utc);
        return new DateTime(utc.Year, utc.Month, utc.Day, utc.Hour, 0, 0, DateTimeKind.Utc);
    }

    private static DateTime AsUtc(DateTime value) =>
        value.Kind == DateTimeKind.Utc ? value : DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private sealed class HourBucketRow
    {
        public int MeterId { get; set; }
        public DateTime HourStart { get; set; }
        public decimal Kwh { get; set; }
    }

    private sealed class WindowValuesRow
    {
        public int MeterId { get; set; }
        public decimal? Latest { get; set; }
        public decimal? AtDay { get; set; }
        public decimal? FirstInDay { get; set; }
        public decimal? AtWeek { get; set; }
        public decimal? FirstInWeek { get; set; }
        public decimal? AtMonth { get; set; }
        public decimal? FirstInMonth { get; set; }
    }
}
