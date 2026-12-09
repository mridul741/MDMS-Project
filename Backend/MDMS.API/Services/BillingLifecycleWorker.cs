using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Services;

public sealed class BillingLifecycleWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<BillingLifecycleWorker> _logger;

    public BillingLifecycleWorker(
        IServiceScopeFactory scopeFactory,
        ILogger<BillingLifecycleWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ProcessBillingLifecycleAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Billing lifecycle processing failed.");
            }

            await Task.Delay(TimeSpan.FromHours(1), stoppingToken);
        }
    }

    private async Task ProcessBillingLifecycleAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MdmsDbContext>();
        var emailService = scope.ServiceProvider.GetRequiredService<IEmailService>();
        var today = DateTime.UtcNow.Date;

        var overdueBills = await db.Bills
            .Where(b =>
                b.Status == BillStatus.Pending &&
                b.DueDate.Date < today)
            .ToListAsync(ct);

        foreach (var bill in overdueBills)
        {
            bill.Status = BillStatus.Overdue;
        }

        var reminderBills = await db.Bills
            .Include(b => b.Customer)
                .ThenInclude(c => c.NotificationPreference)
            .Where(b =>
                b.Status == BillStatus.Pending &&
                b.DueDate.Date > today &&
                b.DueDate.Date <= today.AddDays(3))
            .ToListAsync(ct);

        var reminders = new List<(Bill Bill, Notification Notification)>();
        foreach (var bill in reminderBills)
        {
            var message =
                $"Payment for bill {bill.Id} is due on {bill.DueDate:dd MMM yyyy}. " +
                "Please pay before the due date to avoid the late fee.";
            var alreadyNotified = await db.Notifications.AnyAsync(
                notification =>
                    notification.UserId == bill.CustomerId &&
                    notification.Category == NotificationCategory.PaymentDueSoon &&
                    notification.Message == message,
                ct);

            if (alreadyNotified)
            {
                continue;
            }

            var notification = new Notification
            {
                UserId = bill.CustomerId,
                Category = NotificationCategory.PaymentDueSoon,
                Title = "Payment due soon",
                Message = message,
                IsRead = false,
                Timestamp = DateTime.UtcNow
            };
            db.Notifications.Add(notification);
            reminders.Add((bill, notification));
        }

        if (overdueBills.Count > 0 || reminders.Count > 0)
        {
            await db.SaveChangesAsync(ct);
        }

        foreach (var (bill, _) in reminders)
        {
            var preference = bill.Customer.NotificationPreference;
            var message =
                $"Payment for bill {bill.Id} is due on {bill.DueDate:dd MMM yyyy}. " +
                "Please pay before the due date to avoid the late fee.";

            if (preference?.EmailEnabled == true)
            {
                try
                {
                    await emailService.SendNotificationEmailAsync(
                        bill.Customer.Email,
                        bill.Customer.Name,
                        "Your electricity bill is due soon",
                        message,
                        ct);
                }
                catch (Exception exception)
                {
                    _logger.LogError(
                        exception,
                        "Payment reminder email failed for bill {BillId}.",
                        bill.Id);
                }
            }

            if (preference?.SmsEnabled == true)
            {
                _logger.LogInformation(
                    "Simulated payment reminder SMS for bill {BillId}, customer {CustomerId}: {Message}",
                    bill.Id,
                    bill.CustomerId,
                    message);
            }
        }
    }
}
