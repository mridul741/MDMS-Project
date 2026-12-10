using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

/// <summary>
/// One audit event. Shared structure for every team: who (actor), what (action), on which
/// resource, when, with what result, plus optional metadata. Write it with
/// <c>IAuditLogger.LogAsync(new AuditEntry(...))</c> (backend) or <c>logAudit({...})</c>
/// (frontend / simulator) — see README "How to log audit events".
/// </summary>
public sealed class AuditLog
{
    public int Id { get; set; }
    /// <summary>Unique human-readable code (e.g. AUD-3f2a…).</summary>
    public string LogCode { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; }

    /// <summary>actorId: domain user id; null for the system / simulator.</summary>
    public int? UserId { get; set; }
    /// <summary>actorName: user's name, or "system" / "simulator".</summary>
    public string UserName { get; set; } = string.Empty;
    /// <summary>actorRole: EnterpriseAdmin, ZoneAdmin, Customer or System.</summary>
    public string ActorRole { get; set; } = string.Empty;

    /// <summary>Action code from AuditActions (e.g. CREATE, LOGIN, ALERT_RESOLVE).</summary>
    public string Action { get; set; } = string.Empty;
    /// <summary>Kind of thing acted on (e.g. Meter, Alert, Bill, Session).</summary>
    public string ResourceType { get; set; } = string.Empty;
    /// <summary>Identifier of the thing acted on (e.g. MTR-1001, 25), if any.</summary>
    public string? ResourceId { get; set; }
    /// <summary>Human-readable summary of what happened.</summary>
    public string Description { get; set; } = string.Empty;
    /// <summary>Legacy combined "Type/Id …" text, kept for existing exports.</summary>
    public string Resource { get; set; } = string.Empty;

    /// <summary>result: Success or Failed (exposed as SUCCESS / FAILURE).</summary>
    public AuditStatus Status { get; set; } = AuditStatus.Success;
    /// <summary>Optional JSON object with extra details.</summary>
    public string? Metadata { get; set; }

    public User? User { get; set; }
}
