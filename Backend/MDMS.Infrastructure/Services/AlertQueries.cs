using System.Linq.Expressions;
using MDMS.Application.DTOs.Alerts;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Infrastructure.Services;

/// <summary>Shared alert query pieces (projection and "most urgent first" ordering).</summary>
public static class AlertQueries
{
    public static readonly Expression<Func<Alert, AlertListItemDto>> ToListItem = a => new AlertListItemDto(
        a.Id.ToString(),
        a.MeterId.HasValue ? a.MeterId.Value.ToString() : "",
        a.Meter != null ? a.Meter.MeterNumber : "",
        a.CustomerId.HasValue
            ? a.CustomerId.Value.ToString()
            : a.Meter != null ? a.Meter.OwnerId.ToString() : "",
        a.Meter != null ? a.Meter.Owner.Name : "",
        a.ZoneId.ToString(),
        a.Zone.Name,
        a.Rule,
        a.Title,
        a.Message,
        a.Type,
        a.Severity.ToString(),
        a.Status.ToString(),
        a.Value,
        a.Threshold,
        a.Timestamp,
        a.Timestamp,
        a.AcknowledgedAt,
        a.AcknowledgedBy,
        a.ResolvedAt,
        a.ResolvedBy,
        a.Notes
            .OrderBy(n => n.CreatedAt)
            .Select(n => new AlertNoteDto(n.Author, n.Text, n.CreatedAt))
            .ToList());

    /// <summary>Unresolved before resolved, then Critical → High → Medium → Low, then newest.</summary>
    public static IOrderedQueryable<Alert> OrderByPriority(this IQueryable<Alert> query) =>
        query
            .OrderBy(a => a.Status == AlertStatus.Open ? 0 : a.Status == AlertStatus.Acknowledged ? 1 : 2)
            .ThenBy(a => a.Severity == AlertSeverity.Critical ? 0
                : a.Severity == AlertSeverity.High ? 1
                : a.Severity == AlertSeverity.Medium ? 2
                : 3)
            .ThenByDescending(a => a.Timestamp);
}
