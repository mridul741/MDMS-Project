namespace MDMS.Application.DTOs.Notifications;

public sealed record NotificationDto(
    int Id,
    string Category,
    string Title,
    string Message,
    bool IsRead,
    DateTime Timestamp);
