namespace MDMS.Domain.Entities;

public sealed class UserNotificationPreference
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public bool EmailEnabled { get; set; } = true;
    public bool SmsEnabled { get; set; }
    /// <summary>Show notifications in the in-app bell / notification centre.</summary>
    public bool InAppEnabled { get; set; } = true;
    /// <summary>Master switch for meter-alert notifications (all channels).</summary>
    public bool AlertNotificationsEnabled { get; set; } = true;

    public User User { get; set; } = null!;
}
