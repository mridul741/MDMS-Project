using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Alert
{
    public int Id { get; set; }
    public int ZoneId { get; set; }
    public int? MeterId { get; set; }
    /// <summary>Owner of the meter when the alert was raised.</summary>
    public int? CustomerId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    /// <summary>Automatic rule code (see AlertRules), or null for manually created alerts.</summary>
    public string? Rule { get; set; }
    public AlertSeverity Severity { get; set; }
    public AlertStatus Status { get; set; } = AlertStatus.Open;
    /// <summary>Measured value that triggered the rule (unit depends on the rule).</summary>
    public decimal? Value { get; set; }
    /// <summary>Zone threshold the value was compared with.</summary>
    public decimal? Threshold { get; set; }
    /// <summary>When the alert was created.</summary>
    public DateTime Timestamp { get; set; }
    public DateTime? AcknowledgedAt { get; set; }
    public string? AcknowledgedBy { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public string? ResolvedBy { get; set; }

    public Zone Zone { get; set; } = null!;
    public Meter? Meter { get; set; }
    public User? Customer { get; set; }
    public ICollection<AlertNote> Notes { get; set; } = new List<AlertNote>();
}
