using MDMS.Domain.Services;

namespace MDMS.Application.Interfaces;

/// <summary>
/// The shared way to record audit events from backend code.
/// <code>
/// await _audit.LogAsync(new AuditEntry(
///     AuditActions.BillGenerated, "Bill", bill.Id.ToString(),
///     $"Generated bill for {bill.BillingMonth:MMM yyyy}",
///     ActorId: actor.DomainUserId,
///     Metadata: new Dictionary&lt;string, object?&gt; { ["amount"] = bill.TotalAmount }), ct);
/// </code>
/// Logging never throws: a failure is logged and <c>false</c> is returned, so the main action
/// is never broken by auditing. The entry is saved on its own (not part of the caller's
/// transaction) — if it must commit atomically with your change, add
/// <c>entry.ToEntity(DateTime.UtcNow)</c> to your own DbContext instead.
/// </summary>
public interface IAuditLogger
{
    /// <summary>Records the event; returns false (never throws) if it could not be saved.</summary>
    Task<bool> LogAsync(AuditEntry entry, CancellationToken ct = default);
}
