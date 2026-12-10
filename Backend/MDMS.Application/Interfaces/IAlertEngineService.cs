namespace MDMS.Application.Interfaces;

/// <summary>One alert raised or escalated by an engine run.</summary>
public sealed record AlertEngineChange(
    int AlertId,
    string Rule,
    string MeterNumber,
    string Severity,
    bool Escalated,
    string Message);

public sealed record AlertEngineRunResult(
    int MetersEvaluated,
    int Created,
    int Escalated,
    int SkippedDuplicates,
    IReadOnlyList<AlertEngineChange> Changes);

public interface IAlertEngineService
{
    /// <summary>
    /// Evaluates the live alert rules for every active meter at <paramref name="nowUtc"/>,
    /// creates alerts that are not already open/acknowledged, escalates the severity of open
    /// ones when the condition got worse, and writes "system" audit log entries.
    /// </summary>
    Task<AlertEngineRunResult> EvaluateAsync(DateTime nowUtc, CancellationToken ct = default);
}
