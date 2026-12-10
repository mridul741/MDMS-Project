using System.ComponentModel.DataAnnotations;
using MDMS.Application.DTOs.Common;

namespace MDMS.Application.DTOs.Operations;

public sealed record CsvPreviewRowDto(
    int RowNumber,
    Dictionary<string, string> Fields,
    bool IsValid,
    string? ErrorMessage);

public sealed record CsvImportPreviewDto(
    int ImportJobId,
    string JobType,
    string FileName,
    int TotalRows,
    int ValidRows,
    int InvalidRows,
    IReadOnlyList<CsvPreviewRowDto> Rows);

public sealed record CsvImportCommitResultDto(
    int ImportJobId,
    int CommittedCount,
    string Message);

public sealed class BulkDeactivateRequestDto
{
    [Required, MinLength(1)]
    public List<int> Ids { get; set; } = new();
}

public sealed record BulkOutcomeItemDto(
    int Id,
    string Identifier,
    bool Success,
    string Message);

public sealed record BulkDeactivateResponseDto(
    int RequestedCount,
    int SucceededCount,
    int FailedCount,
    IReadOnlyList<BulkOutcomeItemDto> Outcomes);

public sealed record ConsumptionReportRowDto(
    string Label,
    decimal ConsumptionKwh,
    int MeterCount);

public sealed record ConsumptionReportDto(
    string Scope,
    string Range,
    DateTime StartDate,
    DateTime EndDate,
    decimal TotalConsumptionKwh,
    IReadOnlyList<ChartPointDto> Series,
    IReadOnlyList<ConsumptionReportRowDto> Rows);

public sealed record FileExportResultDto(
    byte[] Content,
    string ContentType,
    string FileName);

public sealed record ZoneMapMarkerDto(
    int Id,
    string Code,
    string Name,
    string Location,
    double? Latitude,
    double? Longitude,
    int CustomerCount,
    decimal MonthlyConsumptionKwh,
    int CriticalAlertCount,
    string Status,
    int OpenAlertCount = 0,
    int AcknowledgedAlertCount = 0);
