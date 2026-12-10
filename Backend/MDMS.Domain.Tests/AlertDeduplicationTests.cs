using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

public sealed class AlertDeduplicationTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);

    private static AlertCandidate Candidate(AlertSeverity severity, string rule = AlertRules.HighConsumption) =>
        new(rule, severity, 7m, 5m, "Threshold", "High consumption", "MTR-1004 drew 7 kW");

    private static Alert Existing(AlertStatus status, AlertSeverity severity = AlertSeverity.Medium, string rule = AlertRules.HighConsumption) =>
        new() { Id = 1, MeterId = 4, Rule = rule, Status = status, Severity = severity, Timestamp = Now.AddMinutes(-5) };

    [Fact]
    public void First_alert_for_a_meter_and_rule_is_created()
    {
        var result = AlertDeduplication.Decide(Candidate(AlertSeverity.Medium), Array.Empty<Alert>());
        Assert.Equal(AlertDedupeAction.Create, result.Action);
        Assert.Null(result.Existing);
    }

    [Theory]
    [InlineData(AlertStatus.Open)]
    [InlineData(AlertStatus.Acknowledged)]
    public void No_second_alert_while_one_is_open_or_acknowledged(AlertStatus status)
    {
        var existing = Existing(status);

        var result = AlertDeduplication.Decide(Candidate(AlertSeverity.Medium), new[] { existing });

        Assert.Equal(AlertDedupeAction.Skip, result.Action);
        Assert.Same(existing, result.Existing);
    }

    [Fact]
    public void A_new_alert_is_allowed_after_the_previous_one_is_resolved()
    {
        var resolved = Existing(AlertStatus.Resolved, AlertSeverity.Critical);

        var result = AlertDeduplication.Decide(Candidate(AlertSeverity.Low), new[] { resolved });

        Assert.Equal(AlertDedupeAction.Create, result.Action);
        Assert.Null(result.Existing);
    }

    [Fact]
    public void Worse_condition_escalates_the_unresolved_alert_instead_of_duplicating()
    {
        var open = Existing(AlertStatus.Open, AlertSeverity.Medium);

        var result = AlertDeduplication.Decide(Candidate(AlertSeverity.Critical), new[] { open });

        Assert.Equal(AlertDedupeAction.Escalate, result.Action);
        Assert.Same(open, result.Existing);
    }

    [Fact]
    public void Same_or_lower_severity_never_escalates()
    {
        var open = Existing(AlertStatus.Open, AlertSeverity.High);
        Assert.Equal(AlertDedupeAction.Skip, AlertDeduplication.Decide(Candidate(AlertSeverity.High), new[] { open }).Action);
        Assert.Equal(AlertDedupeAction.Skip, AlertDeduplication.Decide(Candidate(AlertSeverity.Low), new[] { open }).Action);
    }

    [Fact]
    public void Alerts_for_a_different_rule_do_not_block()
    {
        var otherRule = Existing(AlertStatus.Open, rule: AlertRules.InactiveMeter);
        Assert.Equal(AlertDedupeAction.Create, AlertDeduplication.Decide(Candidate(AlertSeverity.Medium), new[] { otherRule }).Action);
    }

    [Fact]
    public void Resolved_history_plus_one_open_alert_still_blocks()
    {
        var resolved = Existing(AlertStatus.Resolved);
        resolved.Id = 2;
        var open = Existing(AlertStatus.Open);
        open.Id = 3;

        var result = AlertDeduplication.Decide(Candidate(AlertSeverity.Low), new[] { resolved, open });

        Assert.Equal(AlertDedupeAction.Skip, result.Action);
        Assert.Equal(3, result.Existing!.Id);
    }
}
