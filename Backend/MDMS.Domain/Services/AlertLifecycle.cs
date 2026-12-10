using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

/// <summary>Why a lifecycle change was refused.</summary>
public sealed record AlertTransitionError(string Code, string Message)
{
    public const string InvalidTransition = "InvalidTransition";
    public const string NoteRequired = "NoteRequired";
    public const string NoteTooLong = "NoteTooLong";
}

/// <summary>
/// Alert lifecycle: Open → Acknowledged → Resolved, or Open → Resolved directly.
/// Nothing leaves Resolved, and a status cannot be "changed" to itself.
/// A note is required to resolve and optional to acknowledge.
/// The frontend mirrors these rules in src/shared/utils/alertLifecycle.ts.
/// </summary>
public static class AlertLifecycle
{
    public const int MaxNoteLength = 1000;

    public static bool CanTransition(AlertStatus from, AlertStatus to) =>
        (from, to) is (AlertStatus.Open, AlertStatus.Acknowledged)
            or (AlertStatus.Open, AlertStatus.Resolved)
            or (AlertStatus.Acknowledged, AlertStatus.Resolved);

    /// <summary>Statuses reachable from <paramref name="from"/>.</summary>
    public static IReadOnlyList<AlertStatus> NextStatuses(AlertStatus from) =>
        Enum.GetValues<AlertStatus>().Where(to => CanTransition(from, to)).ToList();

    /// <summary>Returns why the change is not allowed, or null when it is.</summary>
    public static AlertTransitionError? Validate(AlertStatus from, AlertStatus to, string? note)
    {
        if (!CanTransition(from, to))
        {
            return new AlertTransitionError(
                AlertTransitionError.InvalidTransition,
                $"An alert cannot move from {from} to {to}.");
        }

        var trimmed = note?.Trim() ?? string.Empty;
        if (to == AlertStatus.Resolved && trimmed.Length == 0)
        {
            return new AlertTransitionError(
                AlertTransitionError.NoteRequired,
                "A note is required to resolve an alert.");
        }

        return ValidateNote(trimmed);
    }

    /// <summary>Checks note length (used for standalone notes too).</summary>
    public static AlertTransitionError? ValidateNote(string? note) =>
        (note?.Trim().Length ?? 0) > MaxNoteLength
            ? new AlertTransitionError(
                AlertTransitionError.NoteTooLong,
                $"Notes can be at most {MaxNoteLength} characters.")
            : null;

    /// <summary>
    /// Validates and applies a status change: sets the status, who/when for the new state, and
    /// attaches the note. Returns the error and leaves the alert untouched if not allowed.
    /// </summary>
    public static AlertTransitionError? Apply(
        Alert alert,
        AlertStatus to,
        string actor,
        string? note,
        DateTime nowUtc)
    {
        var error = Validate(alert.Status, to, note);
        if (error is not null)
        {
            return error;
        }

        if (to == AlertStatus.Acknowledged)
        {
            alert.AcknowledgedAt = nowUtc;
            alert.AcknowledgedBy = actor;
        }
        else if (to == AlertStatus.Resolved)
        {
            alert.ResolvedAt = nowUtc;
            alert.ResolvedBy = actor;
        }

        alert.Status = to;

        var trimmed = note?.Trim();
        if (!string.IsNullOrEmpty(trimmed))
        {
            alert.Notes.Add(new AlertNote
            {
                Author = actor,
                Text = trimmed,
                CreatedAt = nowUtc
            });
        }

        return null;
    }
}
