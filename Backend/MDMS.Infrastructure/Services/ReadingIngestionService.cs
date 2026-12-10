using MDMS.Application.DTOs.Readings;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Stores cumulative meter register readings pushed by meters or the reading simulator.
/// Readings must be strictly newer than the meter's latest reading and must never be
/// lower than its latest register value.
/// </summary>
public sealed class ReadingIngestionService : IReadingIngestionService
{
    private const string DefaultSource = "Ingest-API";
    private const string DefaultNotes = "Interval read";
    private const int SourceMaxLength = 60;
    private const int NotesMaxLength = 300;
    // Column is numeric(18,4): 0.1 Wh resolution.
    private const int ReadingDecimals = 4;
    private const decimal MaxReadingValue = 99_999_999_999_999.9999m;
    private static readonly TimeSpan MaxFutureSkew = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan MaxAge = TimeSpan.FromDays(30);

    private readonly MdmsDbContext _db;

    public ReadingIngestionService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<IReadOnlyList<IngestMeterDto>> GetMetersAsync(CancellationToken ct = default)
    {
        var rows = await _db.Meters
            .AsNoTracking()
            .OrderBy(m => m.Id)
            .Select(m => new
            {
                m.Id,
                m.MeterNumber,
                m.ZoneId,
                m.Status,
                m.TariffCategory,
                m.LastReading,
                LastReadingAt = m.Readings.Max(r => (DateTime?)r.ReadingTimestamp),
                LatestValue = m.Readings
                    .OrderByDescending(r => r.ReadingTimestamp)
                    .Select(r => (decimal?)r.ReadingValue)
                    .FirstOrDefault()
            })
            .ToListAsync(ct);

        return rows
            .Select(m => new IngestMeterDto(
                m.Id,
                m.MeterNumber,
                m.ZoneId,
                m.Status.ToString(),
                m.TariffCategory,
                m.LatestValue ?? m.LastReading,
                m.LastReadingAt))
            .ToList();
    }

    public async Task<IngestReadingsResultDto> IngestAsync(
        IReadOnlyList<IngestReadingItemDto> readings,
        CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var rejections = new List<IngestRejectionDto>();
        var candidates = new List<(int Index, IngestReadingItemDto Item, DateTime Timestamp)>();

        for (var i = 0; i < readings.Count; i++)
        {
            var item = readings[i];
            if (item.MeterId <= 0)
            {
                rejections.Add(new(i, item.MeterId, "InvalidMeter", "meterId must be a positive integer."));
                continue;
            }

            if (item.ReadingValue < 0m || item.ReadingValue > MaxReadingValue)
            {
                rejections.Add(new(i, item.MeterId, "InvalidValue", "readingValue is out of range."));
                continue;
            }

            var timestamp = NormalizeUtc(item.Timestamp);
            if (timestamp > now + MaxFutureSkew || timestamp < now - MaxAge)
            {
                rejections.Add(new(i, item.MeterId, "InvalidTimestamp",
                    "timestamp must be within the last 30 days and not in the future."));
                continue;
            }

            candidates.Add((i, item, timestamp));
        }

        if (candidates.Count == 0)
        {
            return BuildResult(0, rejections);
        }

        var meterIds = candidates.Select(c => c.Item.MeterId).Distinct().ToArray();

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);

        // Serialize concurrent ingests for the same meters so ordering checks stay valid.
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM \"Meters\" WHERE \"Id\" = ANY({meterIds}) FOR UPDATE",
            ct);

        var meterStates = await _db.Meters
            .AsNoTracking()
            .Where(m => meterIds.Contains(m.Id))
            .Select(m => new
            {
                m.Id,
                m.Status,
                m.LastReading,
                LastReadingAt = m.Readings.Max(r => (DateTime?)r.ReadingTimestamp),
                LatestValue = m.Readings
                    .OrderByDescending(r => r.ReadingTimestamp)
                    .Select(r => (decimal?)r.ReadingValue)
                    .FirstOrDefault()
            })
            .ToDictionaryAsync(m => m.Id, ct);

        // The latest stored reading is the register floor. Meter.LastReading is only a
        // 2-decimal display copy and may be rounded up, so it is used only when a meter
        // has no readings yet.
        var running = meterStates.ToDictionary(
            kv => kv.Key,
            kv => (Value: kv.Value.LatestValue ?? kv.Value.LastReading,
                   At: kv.Value.LastReadingAt));

        var accepted = new List<MeterReading>();
        foreach (var (index, item, timestamp) in candidates
                     .OrderBy(c => c.Item.MeterId)
                     .ThenBy(c => c.Timestamp)
                     .ThenBy(c => c.Index))
        {
            if (!meterStates.TryGetValue(item.MeterId, out var meter))
            {
                rejections.Add(new(index, item.MeterId, "MeterNotFound", $"Meter {item.MeterId} does not exist."));
                continue;
            }

            if (meter.Status != EntityStatus.Active)
            {
                rejections.Add(new(index, item.MeterId, "MeterInactive", $"Meter {item.MeterId} is not active."));
                continue;
            }

            var state = running[item.MeterId];
            if (state.At.HasValue && timestamp <= state.At.Value)
            {
                rejections.Add(new(index, item.MeterId, "OutOfOrder",
                    $"timestamp must be after the latest reading ({state.At.Value:O})."));
                continue;
            }

            var value = Math.Round(item.ReadingValue, ReadingDecimals, MidpointRounding.AwayFromZero);
            if (value < state.Value)
            {
                rejections.Add(new(index, item.MeterId, "BelowLastReading",
                    $"readingValue {value} is below the latest register value {state.Value}."));
                continue;
            }

            accepted.Add(new MeterReading
            {
                MeterId = item.MeterId,
                ReadingValue = value,
                ReadingTimestamp = timestamp,
                Source = Truncate(item.Source, SourceMaxLength, DefaultSource),
                Notes = Truncate(item.Notes, NotesMaxLength, DefaultNotes)
            });
            running[item.MeterId] = (value, timestamp);
        }

        if (accepted.Count > 0)
        {
            _db.MeterReadings.AddRange(accepted);
            await _db.SaveChangesAsync(ct);

            // Advance LastReading without touching the meter's Version token, so admins
            // editing meter details do not hit concurrency conflicts while readings stream in.
            foreach (var meterId in accepted.Select(r => r.MeterId).Distinct())
            {
                var displayValue = Math.Round(running[meterId].Value, 2, MidpointRounding.AwayFromZero);
                await _db.Meters
                    .Where(m => m.Id == meterId && m.LastReading != displayValue)
                    .ExecuteUpdateAsync(s => s.SetProperty(m => m.LastReading, displayValue), ct);
            }
        }

        await transaction.CommitAsync(ct);
        return BuildResult(accepted.Count, rejections);
    }

    private static IngestReadingsResultDto BuildResult(int accepted, List<IngestRejectionDto> rejections) =>
        new(accepted, rejections.Count, rejections.OrderBy(r => r.Index).ToList());

    private static DateTime NormalizeUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };

    private static string Truncate(string? value, int maxLength, string fallback)
    {
        var trimmed = string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }
}
