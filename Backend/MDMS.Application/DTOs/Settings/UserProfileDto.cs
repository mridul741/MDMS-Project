namespace MDMS.Application.DTOs.Settings;

public sealed record UserProfileDto(
    int UserId,
    string Name,
    string Email,
    string Phone,
    string Role,
    string? ZoneName,
    bool EmailNotificationsEnabled,
    bool SmsNotificationsEnabled);
