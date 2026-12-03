using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class User
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public UserRole Role { get; set; }
    public int? ZoneId { get; set; }
    public EntityStatus Status { get; set; } = EntityStatus.Active;
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? DeactivatedAtUtc { get; set; }
    public string ThemePreference { get; set; } = "light";
    public string LanguagePreference { get; set; } = "en";

    public Zone? Zone { get; set; }
    public ICollection<Meter> Meters { get; set; } = new List<Meter>();
    public ICollection<Bill> Bills { get; set; } = new List<Bill>();
    public ICollection<Notification> Notifications { get; set; } = new List<Notification>();
    public UserNotificationPreference? NotificationPreference { get; set; }
}
