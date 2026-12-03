namespace MDMS.Domain.Entities;

public sealed class UserNotificationPreference
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public bool EmailEnabled { get; set; } = true;
    public bool SmsEnabled { get; set; }

    public User User { get; set; } = null!;
}
