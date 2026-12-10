namespace MDMS.Application.DTOs.Alerts;

public sealed record AlertNoteDto(string Author, string Text, DateTime CreatedAt);

/// <summary>Alert as returned by the alert list/detail/action endpoints (JSON: camelCase).</summary>
public sealed record AlertListItemDto(
    string Id,
    string MeterId,
    string MeterNumber,
    string CustomerId,
    string CustomerName,
    string ZoneId,
    string ZoneName,
    string? Rule,
    string Title,
    string Description,
    string Type,
    string Severity,
    string Status,
    decimal? Value,
    decimal? Threshold,
    DateTime CreatedAt,
    DateTime Timestamp,
    DateTime? AcknowledgedAt,
    string? AcknowledgedBy,
    DateTime? ResolvedAt,
    string? ResolvedBy,
    IReadOnlyList<AlertNoteDto> Notes);

/// <summary>Body for acknowledge / resolve / add-note requests.</summary>
public sealed class AlertActionRequestDto
{
    public string? Note { get; set; }
}

public sealed record ZoneAlertCountsDto(int ZoneId, int Open, int Acknowledged, int Critical);

/// <summary>
/// Alert roll-up for dashboards. Critical counts only unresolved critical alerts;
/// Unresolved = Open + Acknowledged.
/// </summary>
public sealed record AlertSummaryDto(
    int Open,
    int Acknowledged,
    int Resolved,
    int Unresolved,
    int Critical,
    IReadOnlyList<ZoneAlertCountsDto> ByZone);

public enum AlertActionOutcome
{
    Ok,
    NotFound,
    Forbidden,
    Rejected
}

public sealed record AlertActionResult(
    AlertActionOutcome Outcome,
    AlertListItemDto? Alert = null,
    string? ErrorCode = null,
    string? ErrorMessage = null);
