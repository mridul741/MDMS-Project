using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Alert
{
    public int Id { get; set; }
    public int ZoneId { get; set; }
    public int? MeterId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public string Rule { get; set; } = string.Empty;
    public AlertSeverity Severity { get; set; }
    public AlertStatus Status { get; set; } = AlertStatus.Open;
    public DateTime Timestamp { get; set; }
    public string? WhoChanged { get; set; }
    public DateTime? ChangedAt { get; set; }
    public string? Note { get; set; }

    public Zone Zone { get; set; } = null!;
    public Meter? Meter { get; set; }
}
