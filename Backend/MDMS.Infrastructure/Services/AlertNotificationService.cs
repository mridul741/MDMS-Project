using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MDMS.Infrastructure.Services;

/// <summary>An alert to announce (created, or escalated to Critical).</summary>
public sealed record AlertNotificationRequest(Alert Alert, string MeterNumber, bool EscalatedToCritical);

/// <summary>
/// Turns alert events into notifications using <see cref="AlertNotificationPlanner"/>:
/// an in-app <see cref="Notification"/> (bell) when allowed, plus one
/// <see cref="NotificationDelivery"/> record per channel and recipient ("Sent" or "Skipped").
/// Email and SMS are simulated — recorded and logged, never actually sent.
/// </summary>
public sealed class AlertNotificationService
{
    private readonly MdmsDbContext _db;
    private readonly ILogger<AlertNotificationService> _logger;

    public AlertNotificationService(MdmsDbContext db, ILogger<AlertNotificationService> logger)
    {
        _db = db;
        _logger = logger;
    }

    /// <summary>
    /// Adds notifications and delivery records to the context (the caller saves them, so they
    /// commit together with the alerts). Alerts must already have ids.
    /// </summary>
    public async Task<IReadOnlyList<NotificationDelivery>> StageAsync(
        IReadOnlyList<AlertNotificationRequest> requests,
        DateTime nowUtc,
        CancellationToken ct)
    {
        if (requests.Count == 0)
        {
            return Array.Empty<NotificationDelivery>();
        }

        var zoneIds = requests.Select(r => r.Alert.ZoneId).Distinct().ToList();
        var customerIds = requests
            .Where(r => r.Alert.CustomerId.HasValue)
            .Select(r => r.Alert.CustomerId!.Value)
            .Distinct()
            .ToList();

        var users = await _db.Users
            .AsNoTracking()
            .Include(u => u.NotificationPreference)
            .Where(u => customerIds.Contains(u.Id) ||
                        (u.Role == UserRole.ZoneAdmin && u.ZoneId != null && zoneIds.Contains(u.ZoneId.Value)))
            .ToListAsync(ct);

        var zoneNames = await _db.Zones
            .AsNoTracking()
            .Where(z => zoneIds.Contains(z.Id))
            .ToDictionaryAsync(z => z.Id, z => z.Name, ct);

        var recipientsById = users.ToDictionary(u => u.Id, ToRecipient);
        var adminsByZone = users
            .Where(u => u.Role == UserRole.ZoneAdmin && u.ZoneId.HasValue)
            .GroupBy(u => u.ZoneId!.Value)
            .ToDictionary(g => g.Key, g => g.Select(ToRecipient).ToList());

        var deliveries = new List<NotificationDelivery>();
        foreach (var request in requests)
        {
            var alert = request.Alert;
            var context = new AlertNotificationContext(
                alert.Id,
                request.MeterNumber,
                zoneNames.GetValueOrDefault(alert.ZoneId, $"Zone {alert.ZoneId}"),
                alert.Title,
                alert.Message,
                alert.Severity,
                request.EscalatedToCritical);

            var customer = alert.CustomerId is { } customerId ? recipientsById.GetValueOrDefault(customerId) : null;
            var admins = adminsByZone.GetValueOrDefault(alert.ZoneId) ?? new List<NotificationRecipient>();

            foreach (var plan in AlertNotificationPlanner.Plan(context, customer, admins))
            {
                Notification? inApp = null;
                if (plan.Channel == NotificationChannel.InApp && plan.Status == NotificationDeliveryStatus.Sent)
                {
                    inApp = new Notification
                    {
                        UserId = plan.UserId,
                        Category = NotificationCategory.MeterAlert,
                        Title = Truncate(plan.Subject, 160),
                        Message = Truncate(plan.Message, 500),
                        IsRead = false,
                        Timestamp = nowUtc,
                        AlertId = alert.Id
                    };
                    _db.Notifications.Add(inApp);
                }

                var delivery = new NotificationDelivery
                {
                    UserId = plan.UserId,
                    AlertId = alert.Id,
                    Notification = inApp,
                    Channel = plan.Channel,
                    Recipient = Truncate(plan.Recipient, 200),
                    Subject = Truncate(plan.Subject, 200),
                    Message = Truncate(plan.Message, 1000),
                    Status = plan.Status,
                    Reason = plan.Reason is null ? null : Truncate(plan.Reason, 200),
                    CreatedAt = nowUtc
                };
                _db.NotificationDeliveries.Add(delivery);
                deliveries.Add(delivery);
            }
        }

        return deliveries;
    }

    /// <summary>Writes the simulated email/SMS "sends" to the log (call after commit).</summary>
    public void LogSimulatedSends(IEnumerable<NotificationDelivery> deliveries)
    {
        foreach (var delivery in deliveries)
        {
            if (delivery.Status != NotificationDeliveryStatus.Sent || delivery.Channel == NotificationChannel.InApp)
            {
                continue;
            }

            if (delivery.Channel == NotificationChannel.Email)
            {
                _logger.LogInformation(
                    "[SIMULATED EMAIL] to {Recipient} (alert {AlertId}) subject \"{Subject}\": {Message}",
                    delivery.Recipient, delivery.AlertId, delivery.Subject, delivery.Message);
            }
            else
            {
                _logger.LogInformation(
                    "[SIMULATED SMS] to {Recipient} (alert {AlertId}): {Message}",
                    delivery.Recipient, delivery.AlertId, delivery.Message);
            }
        }
    }

    private static NotificationRecipient ToRecipient(User user) => new(
        user.Id,
        user.Name,
        user.Role,
        user.Status == EntityStatus.Active,
        user.Email,
        user.Phone,
        user.NotificationPreference);

    private static string Truncate(string value, int maxLength) =>
        value.Length <= maxLength ? value : value[..maxLength];
}
