namespace MDMS.Application.DTOs.Readings;

/// <summary>Which meters a reading query covers. Null members are not filtered.</summary>
public sealed record ReadingScope(int? ZoneId = null, int? OwnerId = null, int? MeterId = null);

/// <summary>kWh consumed by one meter (or one zone when grouped) during one UTC hour.</summary>
public sealed record HourlyConsumptionDto(
    int? MeterId,
    int? OwnerId,
    int ZoneId,
    DateTime HourStartUtc,
    decimal Kwh);

/// <summary>kWh consumed per zone over the last 1, 7 and 30 days.</summary>
public sealed record ZoneConsumptionDto(
    int ZoneId,
    string ZoneName,
    decimal Daily,
    decimal Weekly,
    decimal Monthly);

/// <summary>Freshness of the readings in a scope, for "last synced" indicators.</summary>
public sealed record ReadingStatusDto(
    DateTime? LatestReadingAt,
    int ActiveMeters,
    int ReportingMeters,
    DateTime ServerTimeUtc);
