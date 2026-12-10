using MDMS.Application.DTOs.Alerts;
using MDMS.Domain.Enums;

namespace MDMS.Application.Interfaces;

/// <summary>Alert lifecycle actions, roll-up counts and customer alert reads.</summary>
public interface IAlertWorkflowService
{
    /// <summary>
    /// Moves an alert to Acknowledged or Resolved for a Zone Admin of the alert's zone.
    /// Every attempt (allowed or refused) writes an audit log entry.
    /// </summary>
    Task<AlertActionResult> ChangeStatusAsync(
        int alertId,
        AlertStatus target,
        string? note,
        CurrentUserContext actor,
        CancellationToken ct = default);

    /// <summary>Adds a note to an alert in the Zone Admin's zone (audited).</summary>
    Task<AlertActionResult> AddNoteAsync(
        int alertId,
        string? note,
        CurrentUserContext actor,
        CancellationToken ct = default);

    /// <summary>Open / acknowledged / critical counts, overall and per zone.</summary>
    Task<AlertSummaryDto> GetSummaryAsync(int? zoneId, int? ownerId, CancellationToken ct = default);

    /// <summary>
    /// Alerts on the customer's own meters, most urgent first (read-only). Operator notes and
    /// staff names are omitted.
    /// </summary>
    Task<IReadOnlyList<AlertListItemDto>> GetCustomerAlertsAsync(
        int ownerId,
        string? status,
        int limit,
        CancellationToken ct = default);
}
