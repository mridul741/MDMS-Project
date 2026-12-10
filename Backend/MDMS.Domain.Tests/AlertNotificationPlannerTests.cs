using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

public sealed class AlertNotificationPlannerTests
{
    private static AlertNotificationContext Alert(AlertSeverity severity, bool escalated = false) => new(
        AlertId: 42,
        MeterNumber: "MTR-1004",
        ZoneName: "North Metro",
        Title: "High consumption",
        Message: "MTR-1004 drew 11.84 kW, above the zone limit of 5.00 kW.",
        Severity: severity,
        EscalatedToCritical: escalated);

    private static NotificationRecipient Customer(
        bool email = true, bool sms = false, bool inApp = true, bool alerts = true, bool active = true, string phone = "+91 98450 00001") => new(
        7, "Neha Iyer", UserRole.Customer, active, "customer04@mdms.local", phone,
        new UserNotificationPreference { EmailEnabled = email, SmsEnabled = sms, InAppEnabled = inApp, AlertNotificationsEnabled = alerts });

    private static NotificationRecipient Admin(int id = 2, bool sms = true) => new(
        id, "Priya Sharma", UserRole.ZoneAdmin, true, "zone.north@mdms.local", "+91 98450 10001",
        new UserNotificationPreference { EmailEnabled = true, SmsEnabled = sms, InAppEnabled = true, AlertNotificationsEnabled = true });

    [Fact]
    public void Customer_is_notified_of_any_new_alert_on_their_meter()
    {
        var recipients = AlertNotificationPlanner.SelectRecipients(Alert(AlertSeverity.Low), Customer(), new[] { Admin() });

        var only = Assert.Single(recipients);
        Assert.Equal(UserRole.Customer, only.Role);
    }

    [Fact]
    public void Zone_admins_are_notified_only_for_critical_alerts()
    {
        var admins = new[] { Admin(2), Admin(3) };

        Assert.DoesNotContain(
            AlertNotificationPlanner.SelectRecipients(Alert(AlertSeverity.High), Customer(), admins),
            r => r.Role == UserRole.ZoneAdmin);

        var critical = AlertNotificationPlanner.SelectRecipients(Alert(AlertSeverity.Critical), Customer(), admins);
        Assert.Equal(new[] { 7, 2, 3 }, critical.Select(r => r.UserId));
    }

    [Fact]
    public void Escalation_to_critical_notifies_zone_admins_but_not_the_customer_again()
    {
        var recipients = AlertNotificationPlanner.SelectRecipients(
            Alert(AlertSeverity.Critical, escalated: true), Customer(), new[] { Admin() });

        var only = Assert.Single(recipients);
        Assert.Equal(UserRole.ZoneAdmin, only.Role);
        Assert.StartsWith("Alert escalated to CRITICAL", AlertNotificationPlanner.BuildSubject(Alert(AlertSeverity.Critical, true), UserRole.ZoneAdmin));
    }

    [Fact]
    public void Alert_without_a_customer_still_reaches_admins_when_critical()
    {
        var recipients = AlertNotificationPlanner.SelectRecipients(Alert(AlertSeverity.Critical), null, new[] { Admin() });
        Assert.Equal(UserRole.ZoneAdmin, Assert.Single(recipients).Role);
    }

    [Fact]
    public void Every_channel_gets_a_record_and_disabled_channels_are_skipped()
    {
        var plan = AlertNotificationPlanner.PlanChannels(Alert(AlertSeverity.High), Customer(email: true, sms: false, inApp: true));

        Assert.Equal(3, plan.Count);
        var inApp = plan.Single(p => p.Channel == NotificationChannel.InApp);
        var email = plan.Single(p => p.Channel == NotificationChannel.Email);
        var sms = plan.Single(p => p.Channel == NotificationChannel.Sms);

        Assert.Equal(NotificationDeliveryStatus.Sent, inApp.Status);
        Assert.Equal("user:7", inApp.Recipient);
        Assert.Equal(NotificationDeliveryStatus.Sent, email.Status);
        Assert.Equal("customer04@mdms.local", email.Recipient);
        Assert.Null(email.Reason);
        Assert.Equal(NotificationDeliveryStatus.Skipped, sms.Status);
        Assert.Equal("SMS notifications are turned off", sms.Reason);
    }

    [Fact]
    public void Customer_with_email_off_and_sms_on_gets_only_sms()
    {
        var customer = Customer(email: false, sms: true, inApp: false);

        var plan = AlertNotificationPlanner.Plan(Alert(AlertSeverity.High), customer, Array.Empty<NotificationRecipient>());

        var sent = plan.Where(p => p.Status == NotificationDeliveryStatus.Sent).ToList();
        var only = Assert.Single(sent);
        Assert.Equal(NotificationChannel.Sms, only.Channel);
        Assert.Equal("+91 98450 00001", only.Recipient);
        Assert.Equal("Email notifications are turned off",
            plan.Single(p => p.Channel == NotificationChannel.Email).Reason);
    }

    [Theory]
    [InlineData(AlertSeverity.Critical, true)]
    [InlineData(AlertSeverity.High, false)]
    [InlineData(AlertSeverity.Medium, false)]
    [InlineData(AlertSeverity.Low, false)]
    public void Zone_admin_is_notified_of_critical_alerts_only(AlertSeverity severity, bool notified)
    {
        var plan = AlertNotificationPlanner.Plan(Alert(severity), Customer(), new[] { Admin() });

        var adminDeliveries = plan.Where(p => p.Role == UserRole.ZoneAdmin).ToList();
        Assert.Equal(notified, adminDeliveries.Count > 0);
        if (notified)
        {
            Assert.Contains(adminDeliveries, p => p.Channel == NotificationChannel.Email && p.Status == NotificationDeliveryStatus.Sent);
        }
    }

    [Fact]
    public void Turning_off_alert_notifications_skips_all_channels()
    {
        var plan = AlertNotificationPlanner.PlanChannels(Alert(AlertSeverity.Critical), Customer(alerts: false, sms: true));
        Assert.All(plan, p =>
        {
            Assert.Equal(NotificationDeliveryStatus.Skipped, p.Status);
            Assert.Equal("Alert notifications are turned off", p.Reason);
        });
    }

    [Fact]
    public void Deactivated_users_get_nothing()
    {
        var plan = AlertNotificationPlanner.PlanChannels(Alert(AlertSeverity.Critical), Customer(active: false));
        Assert.All(plan, p => Assert.Equal("Account is deactivated", p.Reason));
    }

    [Fact]
    public void Missing_phone_skips_sms_even_when_enabled()
    {
        var plan = AlertNotificationPlanner.PlanChannels(Alert(AlertSeverity.High), Customer(sms: true, phone: " "));
        Assert.Equal("No phone number on file", plan.Single(p => p.Channel == NotificationChannel.Sms).Reason);
    }

    [Fact]
    public void Missing_preferences_use_defaults_email_and_in_app_on_sms_off()
    {
        var noPrefs = new NotificationRecipient(9, "New User", UserRole.Customer, true, "new@mdms.local", "+91 1", null);
        var plan = AlertNotificationPlanner.PlanChannels(Alert(AlertSeverity.Medium), noPrefs);

        Assert.Equal(NotificationDeliveryStatus.Sent, plan.Single(p => p.Channel == NotificationChannel.InApp).Status);
        Assert.Equal(NotificationDeliveryStatus.Sent, plan.Single(p => p.Channel == NotificationChannel.Email).Status);
        Assert.Equal(NotificationDeliveryStatus.Skipped, plan.Single(p => p.Channel == NotificationChannel.Sms).Status);
    }

    [Fact]
    public void Messages_are_tailored_and_sms_fits_one_message()
    {
        var alert = Alert(AlertSeverity.Critical);
        Assert.Equal("High consumption on your meter MTR-1004", AlertNotificationPlanner.BuildSubject(alert, UserRole.Customer));
        Assert.Equal("CRITICAL alert: High consumption on MTR-1004 (North Metro)", AlertNotificationPlanner.BuildSubject(alert, UserRole.ZoneAdmin));
        Assert.Contains("zone team has been notified", AlertNotificationPlanner.BuildMessage(alert, UserRole.Customer));
        Assert.Contains("Zone Alerts", AlertNotificationPlanner.BuildMessage(alert, UserRole.ZoneAdmin));

        var longSms = AlertNotificationPlanner.BuildSms(new string('x', 400));
        Assert.Equal(AlertNotificationPlanner.SmsMaxLength, longSms.Length);
        Assert.StartsWith("MDMS: ", longSms);
    }
}
