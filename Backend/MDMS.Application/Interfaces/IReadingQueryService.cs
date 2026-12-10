using MDMS.Application.DTOs.Readings;

namespace MDMS.Application.Interfaces;

/// <summary>
/// Bounded, aggregated reads over cumulative meter readings. Every query is limited to a
/// time window so cost does not grow with the size of the readings table.
/// </summary>
public interface IReadingQueryService
{
    /// <summary>Longest window GetHourlyConsumptionAsync accepts (7 days = 168 points per series).</summary>
    static readonly TimeSpan MaxHourlyWindow = TimeSpan.FromDays(7);

    /// <summary>
    /// Hourly consumption (kWh) in [fromUtc, toUtc), computed from register deltas.
    /// When <paramref name="groupByZone"/> is true, meters are summed per zone.
    /// </summary>
    Task<IReadOnlyList<HourlyConsumptionDto>> GetHourlyConsumptionAsync(
        ReadingScope scope,
        DateTime fromUtc,
        DateTime toUtc,
        bool groupByZone,
        CancellationToken ct = default);

    /// <summary>Consumption per zone over the last day, week and 30 days.</summary>
    Task<IReadOnlyList<ZoneConsumptionDto>> GetZoneConsumptionAsync(
        ReadingScope scope,
        CancellationToken ct = default);

    /// <summary>Latest reading time and how many active meters reported recently.</summary>
    Task<ReadingStatusDto> GetStatusAsync(ReadingScope scope, CancellationToken ct = default);
}
