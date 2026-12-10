using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

public sealed class AlertLifecycleTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);

    [Theory]
    [InlineData(AlertStatus.Open, AlertStatus.Acknowledged, true)]
    [InlineData(AlertStatus.Open, AlertStatus.Resolved, true)]
    [InlineData(AlertStatus.Acknowledged, AlertStatus.Resolved, true)]
    [InlineData(AlertStatus.Acknowledged, AlertStatus.Open, false)]
    [InlineData(AlertStatus.Resolved, AlertStatus.Open, false)]
    [InlineData(AlertStatus.Resolved, AlertStatus.Acknowledged, false)]
    [InlineData(AlertStatus.Open, AlertStatus.Open, false)]
    [InlineData(AlertStatus.Acknowledged, AlertStatus.Acknowledged, false)]
    [InlineData(AlertStatus.Resolved, AlertStatus.Resolved, false)]
    public void Only_forward_transitions_are_allowed(AlertStatus from, AlertStatus to, bool allowed)
    {
        Assert.Equal(allowed, AlertLifecycle.CanTransition(from, to));
    }

    [Fact]
    public void Next_statuses_follow_the_lifecycle()
    {
        Assert.Equal(new[] { AlertStatus.Acknowledged, AlertStatus.Resolved }, AlertLifecycle.NextStatuses(AlertStatus.Open).OrderBy(s => (int)s));
        Assert.Equal(new[] { AlertStatus.Resolved }, AlertLifecycle.NextStatuses(AlertStatus.Acknowledged));
        Assert.Empty(AlertLifecycle.NextStatuses(AlertStatus.Resolved));
    }

    [Fact]
    public void Acknowledge_records_who_and_when_with_optional_note()
    {
        var alert = new Alert { Status = AlertStatus.Open };

        Assert.Null(AlertLifecycle.Apply(alert, AlertStatus.Acknowledged, "Priya Sharma", null, Now));

        Assert.Equal(AlertStatus.Acknowledged, alert.Status);
        Assert.Equal(Now, alert.AcknowledgedAt);
        Assert.Equal("Priya Sharma", alert.AcknowledgedBy);
        Assert.Null(alert.ResolvedAt);
        Assert.Empty(alert.Notes);
    }

    [Fact]
    public void Resolve_requires_a_note_and_stores_it()
    {
        var alert = new Alert { Status = AlertStatus.Acknowledged };

        var missing = AlertLifecycle.Apply(alert, AlertStatus.Resolved, "Priya", "   ", Now);
        Assert.Equal(AlertTransitionError.NoteRequired, missing?.Code);
        Assert.Equal(AlertStatus.Acknowledged, alert.Status);

        Assert.Null(AlertLifecycle.Apply(alert, AlertStatus.Resolved, "Priya", "  Replaced faulty CT clamp. ", Now));
        Assert.Equal(AlertStatus.Resolved, alert.Status);
        Assert.Equal(Now, alert.ResolvedAt);
        Assert.Equal("Priya", alert.ResolvedBy);
        var note = Assert.Single(alert.Notes);
        Assert.Equal("Replaced faulty CT clamp.", note.Text);
        Assert.Equal("Priya", note.Author);
        Assert.Equal(Now, note.CreatedAt);
    }

    [Fact]
    public void Open_can_be_resolved_directly()
    {
        var alert = new Alert { Status = AlertStatus.Open };
        Assert.Null(AlertLifecycle.Apply(alert, AlertStatus.Resolved, "Priya", "False alarm", Now));
        Assert.Equal(AlertStatus.Resolved, alert.Status);
        Assert.Null(alert.AcknowledgedAt);
    }

    [Fact]
    public void Invalid_transition_leaves_alert_unchanged()
    {
        var resolvedAt = Now.AddHours(-1);
        var alert = new Alert { Status = AlertStatus.Resolved, ResolvedAt = resolvedAt, ResolvedBy = "Asha" };

        var error = AlertLifecycle.Apply(alert, AlertStatus.Open, "Priya", "reopen", Now);

        Assert.Equal(AlertTransitionError.InvalidTransition, error?.Code);
        Assert.Equal(AlertStatus.Resolved, alert.Status);
        Assert.Equal(resolvedAt, alert.ResolvedAt);
        Assert.Equal("Asha", alert.ResolvedBy);
        Assert.Empty(alert.Notes);
    }

    [Fact]
    public void Overlong_notes_are_rejected()
    {
        var note = new string('x', AlertLifecycle.MaxNoteLength + 1);
        Assert.Equal(AlertTransitionError.NoteTooLong, AlertLifecycle.Validate(AlertStatus.Open, AlertStatus.Acknowledged, note)?.Code);
        Assert.Equal(AlertTransitionError.NoteTooLong, AlertLifecycle.ValidateNote(note)?.Code);
        Assert.Null(AlertLifecycle.ValidateNote(new string('x', AlertLifecycle.MaxNoteLength)));
    }
}
