namespace MDMS.Domain.Entities;

/// <summary>A comment on an alert (system escalations, operator notes on acknowledge/resolve).</summary>
public sealed class AlertNote
{
    public int Id { get; set; }
    public int AlertId { get; set; }
    public string Author { get; set; } = string.Empty;
    public string Text { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public Alert Alert { get; set; } = null!;
}
