using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

/// <summary>
/// One delivery attempt of a notification on one channel to one user. Email and SMS are
/// simulated: a "Sent" row plus a log line, no real message. Channels the user has turned off
/// are recorded as "Skipped" with a reason.
/// </summary>
public sealed class NotificationDelivery
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public int? AlertId { get; set; }
    /// <summary>The in-app notification created for this delivery (InApp + Sent only).</summary>
    public int? NotificationId { get; set; }
    public NotificationChannel Channel { get; set; }
    /// <summary>Email address, phone number, or "user:{id}" for in-app.</summary>
    public string Recipient { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public NotificationDeliveryStatus Status { get; set; }
    /// <summary>Why the delivery was skipped (null when sent).</summary>
    public string? Reason { get; set; }
    public DateTime CreatedAt { get; set; }

    public User User { get; set; } = null!;
    public Alert? Alert { get; set; }
    public Notification? Notification { get; set; }
}
