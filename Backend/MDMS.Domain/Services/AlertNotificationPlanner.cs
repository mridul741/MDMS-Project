using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

/// <summary>A user who may receive an alert notification, with their saved preferences.</summary>
public sealed record NotificationRecipient(
    int UserId,
    string Name,
    UserRole Role,
    bool IsActive,
    string Email,
    string Phone,
    UserNotificationPreference? Preferences);

/// <summary>The alert being announced.</summary>
/// <param name="EscalatedToCritical">
/// True when an existing alert was just escalated to Critical (only zone admins are told);
/// false for a newly created alert.
/// </param>
public sealed record AlertNotificationContext(
    int AlertId,
    string MeterNumber,
    string ZoneName,
    string Title,
    string Message,
    AlertSeverity Severity,
    bool EscalatedToCritical = false);

/// <summary>What to do on one channel for one recipient.</summary>
public sealed record PlannedDelivery(
    int UserId,
    UserRole Role,
    NotificationChannel Channel,
    NotificationDeliveryStatus Status,
    string Recipient,
    string Subject,
    string Message,
    string? Reason);

/// <summary>
/// Pure rules for alert notifications.
///
/// Who is notified
/// - The customer who owns the meter: for every newly created alert on their meter.
/// - Every Zone Admin of the alert's zone: when the alert is created as Critical, or when an
///   open alert is escalated to Critical.
///
/// Channels (in-app, email, SMS) follow each recipient's saved preferences. Every channel gets a
/// planned delivery: "Sent" when allowed, otherwise "Skipped" with the reason — so the record
/// always shows what happened on each channel.
/// </summary>
public static class AlertNotificationPlanner
{
    public const int SmsMaxLength = 160;

    public static IReadOnlyList<NotificationRecipient> SelectRecipients(
        AlertNotificationContext alert,
        NotificationRecipient? customer,
        IEnumerable<NotificationRecipient> zoneAdmins)
    {
        var recipients = new List<NotificationRecipient>();
        if (!alert.EscalatedToCritical && customer is not null)
        {
            recipients.Add(customer);
        }

        if (alert.Severity == AlertSeverity.Critical)
        {
            recipients.AddRange(zoneAdmins.Where(admin => admin.Role == UserRole.ZoneAdmin));
        }

        return recipients
            .GroupBy(r => r.UserId)
            .Select(g => g.First())
            .ToList();
    }

    public static IReadOnlyList<PlannedDelivery> PlanChannels(
        AlertNotificationContext alert,
        NotificationRecipient recipient)
    {
        var preferences = recipient.Preferences ?? new UserNotificationPreference();
        var subject = BuildSubject(alert, recipient.Role);
        var message = BuildMessage(alert, recipient.Role);
        var sms = BuildSms(subject);

        string? blockedForAll = !recipient.IsActive
            ? "Account is deactivated"
            : !preferences.AlertNotificationsEnabled
                ? "Alert notifications are turned off"
                : null;

        PlannedDelivery Plan(NotificationChannel channel, string address, string text, string? reason) =>
            new(recipient.UserId,
                recipient.Role,
                channel,
                reason is null ? NotificationDeliveryStatus.Sent : NotificationDeliveryStatus.Skipped,
                address,
                subject,
                text,
                reason);

        return new[]
        {
            Plan(
                NotificationChannel.InApp,
                $"user:{recipient.UserId}",
                message,
                blockedForAll ?? (preferences.InAppEnabled ? null : "In-app notifications are turned off")),
            Plan(
                NotificationChannel.Email,
                recipient.Email.Trim(),
                message,
                blockedForAll
                    ?? (!preferences.EmailEnabled ? "Email notifications are turned off"
                        : string.IsNullOrWhiteSpace(recipient.Email) ? "No email address on file"
                        : null)),
            Plan(
                NotificationChannel.Sms,
                recipient.Phone.Trim(),
                sms,
                blockedForAll
                    ?? (!preferences.SmsEnabled ? "SMS notifications are turned off"
                        : string.IsNullOrWhiteSpace(recipient.Phone) ? "No phone number on file"
                        : null))
        };
    }

    /// <summary>Recipients plus every channel decision for one alert.</summary>
    public static IReadOnlyList<PlannedDelivery> Plan(
        AlertNotificationContext alert,
        NotificationRecipient? customer,
        IEnumerable<NotificationRecipient> zoneAdmins) =>
        SelectRecipients(alert, customer, zoneAdmins)
            .SelectMany(recipient => PlanChannels(alert, recipient))
            .ToList();

    public static string BuildSubject(AlertNotificationContext alert, UserRole role)
    {
        if (role == UserRole.Customer)
        {
            return $"{alert.Title} on your meter {alert.MeterNumber}";
        }

        var prefix = alert.EscalatedToCritical ? "Alert escalated to CRITICAL" : "CRITICAL alert";
        return $"{prefix}: {alert.Title} on {alert.MeterNumber} ({alert.ZoneName})";
    }

    public static string BuildMessage(AlertNotificationContext alert, UserRole role) =>
        role == UserRole.Customer
            ? $"{alert.Message} Your zone team has been notified and will look into it. (Alert #{alert.AlertId})"
            : $"{alert.Message} Review and acknowledge it in Zone Alerts. (Alert #{alert.AlertId})";

    public static string BuildSms(string subject)
    {
        var text = $"MDMS: {subject}";
        return text.Length <= SmsMaxLength ? text : text[..(SmsMaxLength - 1)] + "…";
    }
}
