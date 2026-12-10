using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

/// <summary>
/// Shared audit action codes. Use these instead of free text so the Audit page can filter.
/// Keep in sync with AUDIT_ACTIONS in src/shared/audit/auditCore.ts.
/// </summary>
public static partial class AuditActions
{
    public const string Login = "LOGIN";
    public const string Logout = "LOGOUT";
    public const string Create = "CREATE";
    public const string Update = "UPDATE";
    public const string Delete = "DELETE";
    public const string Activate = "ACTIVATE";
    public const string Deactivate = "DEACTIVATE";
    public const string Import = "IMPORT";
    public const string Export = "EXPORT";
    public const string AlertCreated = "ALERT_CREATED";
    public const string AlertEscalated = "ALERT_ESCALATED";
    public const string AlertAcknowledge = "ALERT_ACKNOWLEDGE";
    public const string AlertResolve = "ALERT_RESOLVE";
    public const string AlertNote = "ALERT_NOTE";
    public const string BillGenerated = "BILL_GENERATED";
    public const string PaymentRecorded = "PAYMENT_RECORDED";
    public const string SimulatorStart = "SIMULATOR_START";
    public const string SimulatorStop = "SIMULATOR_STOP";

    public static readonly IReadOnlyList<string> Known = new[]
    {
        Login, Logout, Create, Update, Delete, Activate, Deactivate, Import, Export,
        AlertCreated, AlertEscalated, AlertAcknowledge, AlertResolve, AlertNote,
        BillGenerated, PaymentRecorded, SimulatorStart, SimulatorStop
    };

    /// <summary>Any UPPER_SNAKE_CASE code up to 40 characters is accepted (new codes allowed).</summary>
    public static bool IsValid(string? action) => action is not null && ActionPattern().IsMatch(action);

    [GeneratedRegex("^[A-Z][A-Z0-9_]{1,39}$")]
    private static partial Regex ActionPattern();
}

/// <summary>actorRole values.</summary>
public static class AuditRoles
{
    public const string System = "System";
}

/// <summary>
/// An audit event to record. Build one and pass it to IAuditLogger.LogAsync (or ToEntity when
/// it must be saved in the caller's own transaction).
/// </summary>
/// <param name="Action">An <see cref="AuditActions"/> code (UPPER_SNAKE_CASE).</param>
/// <param name="ResourceType">What was acted on, e.g. "Bill", "Payment", "Meter".</param>
/// <param name="ResourceId">Its id, e.g. "INV-2026-11"; null if not applicable.</param>
/// <param name="Description">One readable sentence, e.g. "Generated 48 bills for Nov 2026".</param>
/// <param name="Success">False to record a failed attempt (result FAILURE).</param>
/// <param name="ActorId">Domain user id; null for system actions.</param>
/// <param name="ActorName">Defaults to "system" when no actor id is given.</param>
/// <param name="ActorRole">Looked up from ActorId when omitted; "System" without an actor.</param>
/// <param name="Metadata">Optional extra details, stored as a JSON object.</param>
/// <param name="Timestamp">Defaults to now (UTC).</param>
public sealed record AuditEntry(
    string Action,
    string ResourceType,
    string? ResourceId,
    string Description,
    bool Success = true,
    int? ActorId = null,
    string? ActorName = null,
    string? ActorRole = null,
    IReadOnlyDictionary<string, object?>? Metadata = null,
    DateTime? Timestamp = null)
{
    public const int MaxMetadataLength = 4000;

    /// <summary>Builds the entity (validated and truncated to column limits).</summary>
    public AuditLog ToEntity(DateTime nowUtc)
    {
        if (!AuditActions.IsValid(Action))
        {
            throw new ArgumentException($"Audit action '{Action}' must be UPPER_SNAKE_CASE (e.g. {AuditActions.Create}).");
        }

        var resourceType = Clip(string.IsNullOrWhiteSpace(ResourceType) ? "Unknown" : ResourceType.Trim(), 60);
        var resourceId = string.IsNullOrWhiteSpace(ResourceId) ? null : Clip(ResourceId.Trim(), 100);
        var metadata = Metadata is { Count: > 0 } ? JsonSerializer.Serialize(Metadata) : null;
        if (metadata is { Length: > MaxMetadataLength })
        {
            metadata = JsonSerializer.Serialize(new Dictionary<string, object?> { ["truncated"] = true });
        }

        return new AuditLog
        {
            LogCode = NewLogCode(),
            Timestamp = Timestamp ?? nowUtc,
            UserId = ActorId,
            // Empty for a known actor without a name: filled from Users when saved.
            UserName = Clip(string.IsNullOrWhiteSpace(ActorName) ? (ActorId is null ? "system" : string.Empty) : ActorName.Trim(), 150),
            ActorRole = Clip(ActorRole ?? (ActorId is null ? AuditRoles.System : string.Empty), 30),
            Action = Action,
            ResourceType = resourceType,
            ResourceId = resourceId,
            Description = Clip(Description?.Trim() ?? string.Empty, 500),
            Resource = Clip(resourceId is null ? resourceType : $"{resourceType}/{resourceId}", 160),
            Status = Success ? AuditStatus.Success : AuditStatus.Failed,
            Metadata = metadata
        };
    }

    public static string NewLogCode() => $"AUD-{Guid.NewGuid():N}"[..30];

    internal static string Clip(string value, int max) => value.Length <= max ? value : value[..max];
}

/// <summary>
/// Maps audit rows written the old way (free-form Action + "Type/Id …" Resource) onto the shared
/// structure, so existing code keeps working while all stored events use the same vocabulary.
/// Applied automatically when an AuditLog is saved, and by the AddSharedAuditLog migration.
/// </summary>
public static class AuditNormalizer
{
    /// <summary>Old action → shared action (and the resource type to use if none can be parsed).</summary>
    public static readonly IReadOnlyDictionary<string, (string Action, string? ResourceType)> LegacyActions =
        new Dictionary<string, (string, string?)>(StringComparer.Ordinal)
        {
            ["CREATE_ALERT"] = (AuditActions.AlertCreated, "Alert"),
            ["ESCALATE_ALERT"] = (AuditActions.AlertEscalated, "Alert"),
            ["ACKNOWLEDGE_ALERT"] = (AuditActions.AlertAcknowledge, "Alert"),
            ["RESOLVE_ALERT"] = (AuditActions.AlertResolve, "Alert"),
            ["ADD_ALERT_NOTE"] = (AuditActions.AlertNote, "Alert"),
            ["CSV_IMPORT_CUSTOMERS"] = (AuditActions.Import, "Customers"),
            ["CSV_IMPORT_METERS"] = (AuditActions.Import, "Meters"),
            ["CSV_EXPORT_CUSTOMERS"] = (AuditActions.Export, "Customers"),
            ["CSV_EXPORT_METERS"] = (AuditActions.Export, "Meters"),
            ["BULK_DEACTIVATE_CUSTOMERS"] = (AuditActions.Deactivate, "Customers"),
            ["BULK_DEACTIVATE_METERS"] = (AuditActions.Deactivate, "Meters"),
            ["UPDATE_PROFILE"] = (AuditActions.Update, "Profile"),
            ["UPDATE_NOTIFICATION_PREFERENCES"] = (AuditActions.Update, "NotificationPreferences"),
            ["UPDATE_ZONE_SETTINGS"] = (AuditActions.Update, "ZoneSetting"),
            ["UPDATE_ENTERPRISE_SETTINGS"] = (AuditActions.Update, "EnterpriseSettings"),
            ["Payment Successful"] = (AuditActions.PaymentRecorded, "Payment"),
            ["Payment Failed"] = (AuditActions.PaymentRecorded, "Payment"),
            // Billing (Person 1) writes this with free text as the resource, e.g. "December 2026: 5 bills created".
            ["Monthly bills generated"] = (AuditActions.BillGenerated, "Bill"),
        };

    private static readonly string[] GenericVerbs =
    {
        AuditActions.Create, AuditActions.Update, AuditActions.Delete, AuditActions.Activate, AuditActions.Deactivate
    };

    /// <summary>
    /// Fills ResourceType / ResourceId / Description / ActorRole and maps the action when the
    /// row was written the legacy way (ResourceType empty). Rows already in the new shape are
    /// left as they are.
    /// </summary>
    public static void Normalize(AuditLog log)
    {
        if (string.IsNullOrEmpty(log.LogCode))
        {
            log.LogCode = AuditEntry.NewLogCode();
        }

        if (string.IsNullOrEmpty(log.ActorRole) && log.UserId is null)
        {
            log.ActorRole = AuditRoles.System;
        }

        if (!string.IsNullOrEmpty(log.ResourceType))
        {
            return;
        }

        var originalAction = log.Action ?? string.Empty;
        var (parsedType, parsedId, rest) = ParseResource(log.Resource);
        var (action, fallbackType) = MapAction(originalAction);

        log.Action = action;
        // A "Type/Id" resource names its own type; otherwise (free text or a bare word) the
        // mapped type is more reliable than the first word of the text.
        var resourceType = parsedId is null && fallbackType is not null
            ? fallbackType
            : parsedType ?? fallbackType ?? "Unknown";
        log.ResourceType = AuditEntry.Clip(resourceType, 60);
        log.ResourceId = parsedId is null ? null : AuditEntry.Clip(parsedId, 100);
        if (string.IsNullOrWhiteSpace(log.Description))
        {
            var detail = parsedId is null || string.IsNullOrWhiteSpace(rest) ? log.Resource : rest;
            log.Description = AuditEntry.Clip($"{Humanize(originalAction)}: {detail}".Trim(' ', ':'), 500);
        }
    }

    /// <summary>Shared action for an old action code.</summary>
    public static (string Action, string? ResourceType) MapAction(string action)
    {
        if (LegacyActions.TryGetValue(action, out var mapped))
        {
            return mapped;
        }

        foreach (var verb in GenericVerbs)
        {
            var prefix = verb + "_";
            if (action.StartsWith(prefix, StringComparison.Ordinal) && action.Length > prefix.Length)
            {
                return (verb, ToPascal(action[prefix.Length..]));
            }
        }

        var upper = Regex.Replace(action.Trim().ToUpperInvariant(), "[^A-Z0-9]+", "_").Trim('_');
        return (AuditActions.IsValid(upper) ? upper : AuditActions.Update, null);
    }

    /// <summary>"Alert/25 HIGH_CONSUMPTION MTR-1004" → ("Alert", "25", "HIGH_CONSUMPTION MTR-1004").</summary>
    public static (string? Type, string? Id, string Detail) ParseResource(string? resource)
    {
        var text = resource?.Trim() ?? string.Empty;
        if (text.Length == 0)
        {
            return (null, null, string.Empty);
        }

        var match = Regex.Match(text, @"^(?<type>[A-Za-z][A-Za-z0-9]*)(?:/(?<id>\S+))?(?:\((?<count>[^)]*)\))?\s*(?<rest>.*)$");
        if (!match.Success)
        {
            return (null, null, text);
        }

        var id = match.Groups["id"].Success ? match.Groups["id"].Value : null;
        return (match.Groups["type"].Value, id, match.Groups["rest"].Value.Trim());
    }

    private static string ToPascal(string snake) =>
        string.Concat(snake.Split('_', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => CultureInfo.InvariantCulture.TextInfo.ToTitleCase(part.ToLowerInvariant())));

    private static string Humanize(string action)
    {
        if (string.IsNullOrWhiteSpace(action))
        {
            return string.Empty;
        }

        var words = action.Replace('_', ' ').Trim().ToLowerInvariant();
        return char.ToUpperInvariant(words[0]) + words[1..];
    }
}
