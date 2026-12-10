namespace MDMS.Application.DTOs.Readings;

/// <summary>One cumulative register reading pushed by a meter or the simulator.</summary>
public sealed record IngestReadingItemDto(
    int MeterId,
    decimal ReadingValue,
    DateTime Timestamp,
    string? Source,
    string? Notes);

public sealed record IngestReadingsRequestDto(IReadOnlyList<IngestReadingItemDto>? Readings);

/// <summary>
/// Why a reading was refused. Codes: InvalidMeter, MeterNotFound, MeterInactive,
/// InvalidValue, InvalidTimestamp, OutOfOrder, BelowLastReading.
/// </summary>
public sealed record IngestRejectionDto(int Index, int MeterId, string Code, string Reason);

public sealed record IngestReadingsResultDto(
    int Accepted,
    int Rejected,
    IReadOnlyList<IngestRejectionDto> Rejections);

/// <summary>Meter state a reading source needs to continue the cumulative register.</summary>
public sealed record IngestMeterDto(
    int Id,
    string MeterNumber,
    int ZoneId,
    string Status,
    string TariffCategory,
    decimal LastReading,
    DateTime? LastReadingAt);
