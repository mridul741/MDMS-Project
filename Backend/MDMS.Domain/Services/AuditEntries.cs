using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

/// <summary>Who performed an audited action.</summary>
public sealed record AuditActor(int Id, string Name, string Role);

/// <summary>
/// Builds the audit entries for alert lifecycle actions (pure, unit-tested). Used by
/// AlertWorkflowService so the recorded who / what / resource / result is defined in one place.
/// </summary>
public static class AlertAuditEntries
{
    public static string ActionFor(AlertStatus target) => target switch
    {
        AlertStatus.Acknowledged => AuditActions.AlertAcknowledge,
        AlertStatus.Resolved => AuditActions.AlertResolve,
        _ => AuditActions.Update
    };

    /// <summary>A status change attempt; <paramref name="error"/> null means it succeeded.</summary>
    public static AuditEntry StatusChange(
        AuditActor actor,
        Alert alert,
        AlertStatus from,
        AlertStatus to,
        AlertTransitionError? error)
    {
        var metadata = Base(alert);
        metadata["from"] = from.ToString();
        metadata["to"] = to.ToString();
        if (error is not null)
        {
            metadata["error"] = error.Code;
        }

        var description = error is null
            ? $"{Describe(alert)} {from}→{to}"
            : $"{Describe(alert)} {from}→{to} rejected: {error.Message}";
        return Entry(actor, ActionFor(to), alert.Id, description, error is null, metadata);
    }

    public static AuditEntry NoteAdded(AuditActor actor, Alert alert, AlertTransitionError? error)
    {
        var metadata = Base(alert);
        if (error is not null)
        {
            metadata["error"] = error.Code;
        }

        var description = error is null
            ? $"{Describe(alert)}: note added"
            : $"{Describe(alert)}: note rejected: {error.Message}";
        return Entry(actor, AuditActions.AlertNote, alert.Id, description, error is null, metadata);
    }

    public static AuditEntry NotFound(AuditActor actor, string action, int alertId) =>
        Entry(actor, action, alertId, $"Alert {alertId} not found", success: false, metadata: null);

    public static AuditEntry OutsideZone(AuditActor actor, string action, Alert alert, int? actorZoneId)
    {
        var metadata = Base(alert);
        metadata["alertZoneId"] = alert.ZoneId;
        metadata["actorZoneId"] = actorZoneId;
        return Entry(actor, action, alert.Id, $"{Describe(alert)}: denied, outside your zone", success: false, metadata);
    }

    private static Dictionary<string, object?> Base(Alert alert) => new()
    {
        ["rule"] = alert.Rule,
        ["meterNumber"] = alert.Meter?.MeterNumber
    };

    private static string Describe(Alert alert) =>
        $"{alert.Rule ?? alert.Title} alert #{alert.Id} on {alert.Meter?.MeterNumber ?? "no meter"}";

    private static AuditEntry Entry(
        AuditActor actor,
        string action,
        int alertId,
        string description,
        bool success,
        IReadOnlyDictionary<string, object?>? metadata) =>
        new(action, "Alert", alertId.ToString(), description,
            Success: success, ActorId: actor.Id, ActorName: actor.Name, ActorRole: actor.Role, Metadata: metadata);
}

/// <summary>Audit entries for sign-in / sign-out (pure, unit-tested). Never contain passwords.</summary>
public static class AuthAuditEntries
{
    public const string ReasonManual = "manual";
    public const string ReasonIdleTimeout = "idle-timeout";
    public const string ReasonSessionExpired = "session-expired";

    /// <summary>Maps a client-supplied logout reason to manual / idle-timeout.</summary>
    public static string NormalizeLogoutReason(string? reason) =>
        string.Equals(reason?.Trim(), ReasonIdleTimeout, StringComparison.OrdinalIgnoreCase)
            ? ReasonIdleTimeout
            : ReasonManual;

    public static AuditEntry LoginSucceeded(int userId, string name, string email, string role, string? ip) =>
        new(AuditActions.Login, "Session", email, $"{name} signed in",
            ActorId: userId, ActorName: name, ActorRole: role,
            Metadata: new Dictionary<string, object?> { ["ip"] = ip });

    public static AuditEntry LoginFailed(string? attemptedEmail, string reason, string? ip)
    {
        var email = attemptedEmail?.Trim() ?? string.Empty;
        return new(AuditActions.Login, "Session", email.Length > 0 ? email : null,
            $"Failed sign-in for {(email.Length > 0 ? email : "unknown user")}: {reason}",
            Success: false, ActorName: email.Length > 0 ? email : "unknown", ActorRole: "Unknown",
            Metadata: new Dictionary<string, object?> { ["ip"] = ip });
    }

    public static AuditEntry Logout(int userId, string role, string? reason)
    {
        var normalized = NormalizeLogoutReason(reason);
        return new(AuditActions.Logout, "Session", null,
            normalized == ReasonIdleTimeout ? "Signed out automatically after inactivity" : "Signed out",
            ActorId: userId, ActorRole: role,
            Metadata: new Dictionary<string, object?> { ["reason"] = normalized });
    }

    public static AuditEntry SessionExpired(int userId, string name, string role, DateTime expiredAtUtc) =>
        new(AuditActions.Logout, "Session", null, "Session expired; signed out automatically",
            ActorId: userId, ActorName: name, ActorRole: role,
            Metadata: new Dictionary<string, object?>
            {
                ["reason"] = ReasonSessionExpired,
                ["expiredAtUtc"] = expiredAtUtc
            });
}
