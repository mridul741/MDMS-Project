using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Notification
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public NotificationCategory Category { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public bool IsRead { get; set; }
    public DateTime Timestamp { get; set; }
    /// <summary>Alert this notification is about (MeterAlert notifications).</summary>
    public int? AlertId { get; set; }

    public User User { get; set; } = null!;
    public Alert? Alert { get; set; }
}
