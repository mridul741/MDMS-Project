using MDMS.Domain.Entities;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Bounded reads of cumulative readings for charts: one snapshot (the last reading) per UTC
/// hour or day inside a window. Consecutive snapshots give per-bucket consumption, so chart
/// size depends on the window, not on how often meters report.
/// </summary>
internal static class ReadingSnapshots
{
    public enum Bucket
    {
        Hour,
        Day
    }

    /// <summary>Last reading of each bucket in [fromUtc, toUtc], oldest first.</summary>
    public static async Task<List<MeterReading>> LastPerBucketAsync(
        MdmsDbContext db,
        int meterId,
        DateTime fromUtc,
        DateTime toUtc,
        Bucket bucket,
        CancellationToken ct)
    {
        var query = bucket == Bucket.Hour
            ? db.MeterReadings.FromSqlInterpolated($"""
                SELECT DISTINCT ON (date_trunc('hour', "ReadingTimestamp" AT TIME ZONE 'UTC')) *
                FROM "MeterReadings"
                WHERE "MeterId" = {meterId} AND "ReadingTimestamp" >= {fromUtc} AND "ReadingTimestamp" <= {toUtc}
                ORDER BY date_trunc('hour', "ReadingTimestamp" AT TIME ZONE 'UTC'), "ReadingTimestamp" DESC
                """)
            : db.MeterReadings.FromSqlInterpolated($"""
                SELECT DISTINCT ON (date_trunc('day', "ReadingTimestamp" AT TIME ZONE 'UTC')) *
                FROM "MeterReadings"
                WHERE "MeterId" = {meterId} AND "ReadingTimestamp" >= {fromUtc} AND "ReadingTimestamp" <= {toUtc}
                ORDER BY date_trunc('day', "ReadingTimestamp" AT TIME ZONE 'UTC'), "ReadingTimestamp" DESC
                """);

        var rows = await query.AsNoTracking().ToListAsync(ct);
        return rows.OrderBy(r => r.ReadingTimestamp).ToList();
    }

    /// <summary>The most recent <paramref name="count"/> raw readings, oldest first.</summary>
    public static async Task<List<MeterReading>> LatestAsync(
        MdmsDbContext db,
        int meterId,
        int count,
        DateTime? fromUtc,
        DateTime? toUtc,
        CancellationToken ct)
    {
        var query = db.MeterReadings.AsNoTracking().Where(r => r.MeterId == meterId);
        if (fromUtc.HasValue)
        {
            query = query.Where(r => r.ReadingTimestamp >= fromUtc.Value);
        }

        if (toUtc.HasValue)
        {
            query = query.Where(r => r.ReadingTimestamp <= toUtc.Value);
        }

        var rows = await query
            .OrderByDescending(r => r.ReadingTimestamp)
            .Take(count)
            .ToListAsync(ct);
        rows.Reverse();
        return rows;
    }
}
