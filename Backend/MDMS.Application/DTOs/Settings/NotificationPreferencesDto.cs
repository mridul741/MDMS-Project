namespace MDMS.Application.DTOs.Settings;

/// <summary>The signed-in user's notification channel preferences.</summary>
public sealed record NotificationPreferencesDto(
    bool EmailEnabled,
    bool SmsEnabled,
    bool InAppEnabled,
    bool AlertNotificationsEnabled);

/// <summary>Partial update: omitted fields keep their current value.</summary>
public sealed class UpdateNotificationPreferencesRequestDto
{
    public bool? EmailEnabled { get; set; }
    public bool? SmsEnabled { get; set; }
    public bool? InAppEnabled { get; set; }
    public bool? AlertNotificationsEnabled { get; set; }
}
