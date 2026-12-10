using System.Text.Json;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

/// <summary>Who / what / resource / result recorded for alert status changes and sign-in/out.</summary>
public sealed class AuditEntriesTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);
    private static readonly AuditActor Priya = new(2, "Priya Sharma", "ZoneAdmin");

    private static Alert OpenAlert() => new()
    {
        Id = 25,
        ZoneId = 1,
        Rule = AlertRules.HighConsumption,
        Title = "High consumption",
        Status = AlertStatus.Open,
        Severity = AlertSeverity.Critical,
        Meter = new Meter { Id = 4, MeterNumber = "MTR-1004" }
    };

    private static JsonElement Meta(AuditLog log) => JsonDocument.Parse(log.Metadata!).RootElement;

    [Fact]
    public void Acknowledge_is_recorded_with_actor_action_resource_and_success()
    {
        var alert = OpenAlert();
        var error = AlertLifecycle.Apply(alert, AlertStatus.Acknowledged, Priya.Name, null, Now);

        var log = AlertAuditEntries.StatusChange(Priya, alert, AlertStatus.Open, AlertStatus.Acknowledged, error).ToEntity(Now);

        Assert.Null(error);
        Assert.Equal(2, log.UserId);                       // who
        Assert.Equal("Priya Sharma", log.UserName);
        Assert.Equal("ZoneAdmin", log.ActorRole);
        Assert.Equal(AuditActions.AlertAcknowledge, log.Action); // what
        Assert.Equal("Alert", log.ResourceType);           // resource
        Assert.Equal("25", log.ResourceId);
        Assert.Equal(AuditStatus.Success, log.Status);     // result
        Assert.Contains("Open→Acknowledged", log.Description);
        Assert.Equal("Open", Meta(log).GetProperty("from").GetString());
        Assert.Equal("Acknowledged", Meta(log).GetProperty("to").GetString());
        Assert.Equal("MTR-1004", Meta(log).GetProperty("meterNumber").GetString());
    }

    [Fact]
    public void Resolve_is_recorded_as_ALERT_RESOLVE()
    {
        var alert = OpenAlert();
        alert.Status = AlertStatus.Acknowledged;
        var error = AlertLifecycle.Apply(alert, AlertStatus.Resolved, Priya.Name, "Fixed CT clamp", Now);

        var log = AlertAuditEntries.StatusChange(Priya, alert, AlertStatus.Acknowledged, AlertStatus.Resolved, error).ToEntity(Now);

        Assert.Equal(AuditActions.AlertResolve, log.Action);
        Assert.Equal(AuditStatus.Success, log.Status);
        Assert.Equal("Priya Sharma", alert.ResolvedBy);
    }

    [Fact]
    public void Rejected_transition_is_recorded_as_a_failure_with_the_reason()
    {
        var alert = OpenAlert();
        alert.Status = AlertStatus.Resolved;
        var error = AlertLifecycle.Apply(alert, AlertStatus.Acknowledged, Priya.Name, null, Now);

        var log = AlertAuditEntries.StatusChange(Priya, alert, AlertStatus.Resolved, AlertStatus.Acknowledged, error).ToEntity(Now);

        Assert.NotNull(error);
        Assert.Equal(AuditActions.AlertAcknowledge, log.Action);
        Assert.Equal(AuditStatus.Failed, log.Status);
        Assert.Contains("rejected", log.Description);
        Assert.Equal(AlertTransitionError.InvalidTransition, Meta(log).GetProperty("error").GetString());
    }

    [Fact]
    public void Missing_note_on_resolve_is_recorded_as_a_failure()
    {
        var alert = OpenAlert();
        var error = AlertLifecycle.Apply(alert, AlertStatus.Resolved, Priya.Name, " ", Now);

        var log = AlertAuditEntries.StatusChange(Priya, alert, AlertStatus.Open, AlertStatus.Resolved, error).ToEntity(Now);

        Assert.Equal(AuditActions.AlertResolve, log.Action);
        Assert.Equal(AuditStatus.Failed, log.Status);
        Assert.Equal(AlertTransitionError.NoteRequired, Meta(log).GetProperty("error").GetString());
    }

    [Fact]
    public void Not_found_and_outside_zone_attempts_are_failures()
    {
        var missing = AlertAuditEntries.NotFound(Priya, AuditActions.AlertResolve, 999).ToEntity(Now);
        Assert.Equal(("999", AuditStatus.Failed), (missing.ResourceId, missing.Status));

        var other = OpenAlert();
        other.ZoneId = 2;
        var denied = AlertAuditEntries.OutsideZone(Priya, AuditActions.AlertAcknowledge, other, actorZoneId: 1).ToEntity(Now);
        Assert.Equal(AuditStatus.Failed, denied.Status);
        Assert.Equal(2, Meta(denied).GetProperty("alertZoneId").GetInt32());
        Assert.Equal(1, Meta(denied).GetProperty("actorZoneId").GetInt32());
    }

    [Fact]
    public void Note_added_is_recorded_as_ALERT_NOTE()
    {
        var log = AlertAuditEntries.NoteAdded(Priya, OpenAlert(), error: null).ToEntity(Now);
        Assert.Equal((AuditActions.AlertNote, "Alert", "25", AuditStatus.Success), (log.Action, log.ResourceType, log.ResourceId, log.Status));
    }

    [Fact]
    public void Successful_login_records_the_user_and_session()
    {
        var log = AuthAuditEntries.LoginSucceeded(2, "Priya Sharma", "zone.north@mdms.local", "ZoneAdmin", "10.0.0.5").ToEntity(Now);

        Assert.Equal(AuditActions.Login, log.Action);
        Assert.Equal((2, "Priya Sharma", "ZoneAdmin"), (log.UserId, log.UserName, log.ActorRole));
        Assert.Equal(("Session", "zone.north@mdms.local"), (log.ResourceType, log.ResourceId));
        Assert.Equal(AuditStatus.Success, log.Status);
        Assert.Equal("10.0.0.5", Meta(log).GetProperty("ip").GetString());
    }

    [Fact]
    public void Failed_login_records_the_attempted_email_but_never_a_password()
    {
        var log = AuthAuditEntries.LoginFailed("  zone.north@mdms.local ", "Invalid email or password.", null).ToEntity(Now);

        Assert.Equal(AuditActions.Login, log.Action);
        Assert.Null(log.UserId);
        Assert.Equal("zone.north@mdms.local", log.UserName);
        Assert.Equal(AuditStatus.Failed, log.Status);
        Assert.DoesNotContain("password\":", log.Metadata ?? string.Empty, StringComparison.OrdinalIgnoreCase);

        var unknown = AuthAuditEntries.LoginFailed(null, "Missing email", null).ToEntity(Now);
        Assert.Equal("unknown", unknown.UserName);
        Assert.Null(unknown.ResourceId);
    }

    [Theory]
    [InlineData(null, "manual", "Signed out")]
    [InlineData("manual", "manual", "Signed out")]
    [InlineData("IDLE-TIMEOUT", "idle-timeout", "Signed out automatically after inactivity")]
    [InlineData("hacker", "manual", "Signed out")]
    public void Logout_records_the_reason(string? reason, string expectedReason, string expectedDescription)
    {
        var log = AuthAuditEntries.Logout(6, "Customer", reason).ToEntity(Now);

        Assert.Equal(AuditActions.Logout, log.Action);
        Assert.Equal((6, "Customer"), (log.UserId, log.ActorRole));
        Assert.Equal("Session", log.ResourceType);
        Assert.Equal(AuditStatus.Success, log.Status);
        Assert.Equal(expectedDescription, log.Description);
        Assert.Equal(expectedReason, Meta(log).GetProperty("reason").GetString());
    }

    [Fact]
    public void Session_expiry_is_recorded_as_an_automatic_logout()
    {
        var expiredAt = Now.AddMinutes(-3);
        var log = AuthAuditEntries.SessionExpired(3, "Rohan Nair", "ZoneAdmin", expiredAt).ToEntity(Now);

        Assert.Equal(AuditActions.Logout, log.Action);
        Assert.Equal("Rohan Nair", log.UserName);
        Assert.Equal("session-expired", Meta(log).GetProperty("reason").GetString());
        Assert.Equal(expiredAt, Meta(log).GetProperty("expiredAtUtc").GetDateTime());
    }
}
