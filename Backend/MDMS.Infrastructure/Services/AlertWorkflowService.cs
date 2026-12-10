using MDMS.Application.DTOs.Alerts;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Alert lifecycle actions for Zone Admins (own zone only), using <see cref="AlertLifecycle"/>
/// for the rules. The alert row is locked for the duration of a change so two admins cannot
/// act on the same alert at once. Every attempt is audited with its result.
/// </summary>
public sealed class AlertWorkflowService : IAlertWorkflowService
{
    private readonly MdmsDbContext _db;

    public AlertWorkflowService(MdmsDbContext db)
    {
        _db = db;
    }

    public Task<AlertActionResult> ChangeStatusAsync(
        int alertId,
        AlertStatus target,
        string? note,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        return RunAsync(alertId, actor, AlertAuditEntries.ActionFor(target), ct, (alert, auditActor, now) =>
        {
            var from = alert.Status;
            var error = AlertLifecycle.Apply(alert, target, auditActor.Name, note, now);
            return (error, AlertAuditEntries.StatusChange(auditActor, alert, from, target, error));
        });
    }

    public Task<AlertActionResult> AddNoteAsync(
        int alertId,
        string? note,
        CurrentUserContext actor,
        CancellationToken ct = default)
    {
        return RunAsync(alertId, actor, AuditActions.AlertNote, ct, (alert, auditActor, now) =>
        {
            var text = note?.Trim() ?? string.Empty;
            var error = text.Length == 0
                ? new AlertTransitionError(AlertTransitionError.NoteRequired, "Note text is required.")
                : AlertLifecycle.ValidateNote(text);
            if (error is null)
            {
                alert.Notes.Add(new AlertNote { Author = auditActor.Name, Text = text, CreatedAt = now });
            }

            return (error, AlertAuditEntries.NoteAdded(auditActor, alert, error));
        });
    }

    public async Task<AlertSummaryDto> GetSummaryAsync(int? zoneId, int? ownerId, CancellationToken ct = default)
    {
        var query = _db.Alerts.AsNoTracking();
        if (zoneId.HasValue)
        {
            query = query.Where(a => a.ZoneId == zoneId.Value);
        }

        if (ownerId.HasValue)
        {
            query = query.Where(a => a.Meter != null && a.Meter.OwnerId == ownerId.Value);
        }

        var groups = await query
            .GroupBy(a => new { a.ZoneId, a.Status, Critical = a.Severity == AlertSeverity.Critical })
            .Select(g => new { g.Key.ZoneId, g.Key.Status, g.Key.Critical, Count = g.Count() })
            .ToListAsync(ct);

        var open = groups.Where(g => g.Status == AlertStatus.Open).Sum(g => g.Count);
        var acknowledged = groups.Where(g => g.Status == AlertStatus.Acknowledged).Sum(g => g.Count);
        var resolved = groups.Where(g => g.Status == AlertStatus.Resolved).Sum(g => g.Count);
        var critical = groups.Where(g => g.Critical && g.Status != AlertStatus.Resolved).Sum(g => g.Count);

        var byZone = groups
            .GroupBy(g => g.ZoneId)
            .OrderBy(z => z.Key)
            .Select(z => new ZoneAlertCountsDto(
                z.Key,
                z.Where(g => g.Status == AlertStatus.Open).Sum(g => g.Count),
                z.Where(g => g.Status == AlertStatus.Acknowledged).Sum(g => g.Count),
                z.Where(g => g.Critical && g.Status != AlertStatus.Resolved).Sum(g => g.Count)))
            .ToList();

        return new AlertSummaryDto(open, acknowledged, resolved, open + acknowledged, critical, byZone);
    }

    public async Task<IReadOnlyList<AlertListItemDto>> GetCustomerAlertsAsync(
        int ownerId,
        string? status,
        int limit,
        CancellationToken ct = default)
    {
        var query = _db.Alerts
            .AsNoTracking()
            .Where(a => a.MeterId != null && a.Meter!.OwnerId == ownerId);

        if (!string.IsNullOrWhiteSpace(status) &&
            !status.Equals("All", StringComparison.OrdinalIgnoreCase) &&
            Enum.TryParse<AlertStatus>(status.Trim(), ignoreCase: true, out var parsed))
        {
            query = query.Where(a => a.Status == parsed);
        }

        var items = await query
            .OrderByPriority()
            .Take(Math.Clamp(limit, 1, 200))
            .Select(AlertQueries.ToListItem)
            .ToListAsync(ct);

        // Customers see status and times, not internal operator notes or staff names.
        return items
            .Select(a => a with
            {
                AcknowledgedBy = null,
                ResolvedBy = null,
                Notes = Array.Empty<AlertNoteDto>()
            })
            .ToList();
    }

    private async Task<AlertActionResult> RunAsync(
        int alertId,
        CurrentUserContext actor,
        string action,
        CancellationToken ct,
        Func<Alert, AuditActor, DateTime, (AlertTransitionError? Error, AuditEntry Entry)> change)
    {
        var now = DateTime.UtcNow;
        var actorName = await _db.Users
            .Where(u => u.Id == actor.DomainUserId)
            .Select(u => u.Name)
            .FirstOrDefaultAsync(ct) ?? $"User {actor.DomainUserId}";

        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        await _db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT 1 FROM \"Alerts\" WHERE \"Id\" = {alertId} FOR UPDATE", ct);

        var alert = await _db.Alerts
            .Include(a => a.Meter)
            .FirstOrDefaultAsync(a => a.Id == alertId, ct);

        var auditActor = new AuditActor(actor.DomainUserId, actorName, actor.Role);
        AlertActionResult result;
        if (alert is null)
        {
            Stage(AlertAuditEntries.NotFound(auditActor, action, alertId), now);
            result = new AlertActionResult(AlertActionOutcome.NotFound, ErrorMessage: $"Alert {alertId} was not found.");
        }
        else if (actor.Role != "ZoneAdmin" || actor.ZoneId != alert.ZoneId)
        {
            Stage(AlertAuditEntries.OutsideZone(auditActor, action, alert, actor.ZoneId), now);
            result = new AlertActionResult(
                AlertActionOutcome.Forbidden,
                ErrorMessage: "Only the Zone Admin of this alert's zone can change it.");
        }
        else
        {
            var (error, entry) = change(alert, auditActor, now);
            Stage(entry, now);
            result = error is null
                ? new AlertActionResult(AlertActionOutcome.Ok)
                : new AlertActionResult(AlertActionOutcome.Rejected, ErrorCode: error.Code, ErrorMessage: error.Message);
        }

        await _db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);

        if (result.Outcome != AlertActionOutcome.Ok)
        {
            return result;
        }

        var item = await _db.Alerts
            .AsNoTracking()
            .Where(a => a.Id == alertId)
            .Select(AlertQueries.ToListItem)
            .FirstAsync(ct);
        return result with { Alert = item };
    }

    /// <summary>Stages an audit entry in this unit of work (commits with the status change).</summary>
    private void Stage(AuditEntry entry, DateTime now) => _db.AuditLogs.Add(entry.ToEntity(now));
}
