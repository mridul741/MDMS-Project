using MDMS.Application.DTOs.Common;

namespace MDMS.Application.DTOs.Meters;

public sealed record MeterReadingRowDto(
    DateTime Timestamp,
    decimal ReadingValue,
    decimal Difference,
    string Notes);

public sealed record MeterReadingsResponseDto(
    int MeterId,
    string MeterNumber,
    string Range,
    DateTime StartDate,
    DateTime EndDate,
    IReadOnlyList<ChartPointDto> CurrentPeriodSeries,
    IReadOnlyList<ChartPointDto> PreviousPeriodSeries,
    IReadOnlyList<MeterReadingRowDto> Readings);
