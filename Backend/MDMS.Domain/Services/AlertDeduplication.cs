using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

public enum AlertDedupeAction
{
    /// <summary>No unresolved alert for this meter + rule: create a new one.</summary>
    Create,
    /// <summary>An unresolved alert exists and the new condition is more severe: raise it.</summary>
    Escalate,
    /// <summary>An unresolved alert exists and is at least as severe: do nothing.</summary>
    Skip
}

public sealed record AlertDedupeResult(AlertDedupeAction Action, Alert? Existing);

/// <summary>
/// Duplicate prevention for automatic alerts: at most one Open or Acknowledged alert per
/// meter + rule. Resolved alerts never block a new one. (The database enforces the same rule with
/// the partial unique index IX_Alerts_MeterId_Rule_Unresolved.)
/// </summary>
public static class AlertDeduplication
{
    /// <param name="candidate">What the rules say should exist now.</param>
    /// <param name="existingForMeterAndRule">Earlier alerts for the same meter and rule (any status).</param>
    public static AlertDedupeResult Decide(AlertCandidate candidate, IEnumerable<Alert> existingForMeterAndRule)
    {
        var unresolved = existingForMeterAndRule
            .Where(a => a.Status != AlertStatus.Resolved && a.Rule == candidate.Rule)
            .OrderByDescending(a => a.Timestamp)
            .FirstOrDefault();

        if (unresolved is null)
        {
            return new AlertDedupeResult(AlertDedupeAction.Create, null);
        }

        return AlertRuleEngine.Rank(candidate.Severity) > AlertRuleEngine.Rank(unresolved.Severity)
            ? new AlertDedupeResult(AlertDedupeAction.Escalate, unresolved)
            : new AlertDedupeResult(AlertDedupeAction.Skip, unresolved);
    }
}
