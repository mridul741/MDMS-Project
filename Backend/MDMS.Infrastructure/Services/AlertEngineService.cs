using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace MDMS.Infrastructure.Services;

/// <summary>
/// Runs <see cref="AlertRuleEngine"/> against live readings and persists the results.
/// Reading statistics are gathered in PostgreSQL per zone (index lookups plus one small
/// window per meter), so a run costs the same no matter how large the readings table is.
/// </summary>
public sealed class AlertEngineService : IAlertEngineService
{
    public const string SystemActor = "system";

    private readonly MdmsDbContext _db;
    private readonly AlertNotificationService _notifications;

    public AlertEngineService(MdmsDbContext db, AlertNotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    public async Task<AlertEngineRunResult> EvaluateAsync(DateTime nowUtc, CancellationToken ct = default)
    {
        nowUtc = DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc);

        var zones = await _db.Zones
            .AsNoTracking()
            .OrderBy(z => z.Id)
            .Select(z => new { z.Id, z.Setting })
            .ToListAsync(ct);

        var evaluated = new List<(MeterStatsRow Meter, int ZoneId, AlertCandidate Candidate)>();
        var metersEvaluated = 0;
        foreach (var zone in zones)
        {
            var thresholds = AlertThresholds.From(zone.Setting);
            var stats = await LoadZoneStatsAsync(zone.Id, thresholds, nowUtc, ct);
            metersEvaluated += stats.Count;
            foreach (var meter in stats)
            {
                foreach (var candidate in AlertRuleEngine.Evaluate(meter.ToStats(), thresholds, nowUtc))
                {
                    evaluated.Add((meter, zone.Id, candidate));
                }
            }
        }

        if (evaluated.Count == 0)
        {
            return new AlertEngineRunResult(metersEvaluated, 0, 0, 0, Array.Empty<AlertEngineChange>());
        }

        // Unresolved automatic alerts, keyed by meter + rule: never duplicate these.
        var meterIds = evaluated.Select(e => e.Meter.MeterId).Distinct().ToList();
        var unresolved = await _db.Alerts
            .Where(a => a.Rule != null &&
                        a.MeterId != null &&
                        meterIds.Contains(a.MeterId.Value) &&
                        a.Status != AlertStatus.Resolved)
            .ToListAsync(ct);
        var alertsByKey = unresolved
            .GroupBy(a => (a.MeterId!.Value, a.Rule!))
            .ToDictionary(g => g.Key, g => g.ToList());

        var created = new List<(Alert Alert, string MeterNumber)>();
        var escalated = new List<(Alert Alert, string MeterNumber, AlertSeverity From)>();
        var skipped = 0;

        foreach (var (meter, zoneId, candidate) in evaluated)
        {
            var key = (meter.MeterId, candidate.Rule);
            var known = alertsByKey.TryGetValue(key, out var list) ? list : new List<Alert>();
            var decision = AlertDeduplication.Decide(candidate, known);

            if (decision.Existing is { } existing)
            {
                if (decision.Action == AlertDedupeAction.Escalate)
                {
                    var from = existing.Severity;
                    existing.Severity = candidate.Severity;
                    existing.Value = candidate.Value;
                    existing.Threshold = candidate.Threshold;
                    existing.Message = Truncate(candidate.Message, 500);
                    existing.Notes.Add(new AlertNote
                    {
                        Author = SystemActor,
                        Text = Truncate($"Escalated from {from} to {candidate.Severity}: {candidate.Message}", 1000),
                        CreatedAt = nowUtc
                    });
                    escalated.Add((existing, meter.MeterNumber, from));
                }
                else
                {
                    skipped++;
                }

                continue;
            }

            var alert = new Alert
            {
                ZoneId = zoneId,
                MeterId = meter.MeterId,
                CustomerId = meter.OwnerId,
                Rule = candidate.Rule,
                Type = candidate.Type,
                Title = candidate.Title,
                Message = Truncate(candidate.Message, 500),
                Severity = candidate.Severity,
                Status = AlertStatus.Open,
                Value = candidate.Value,
                Threshold = candidate.Threshold,
                Timestamp = nowUtc
            };
            _db.Alerts.Add(alert);
            known.Add(alert);
            alertsByKey[key] = known; // later candidates in this run see it as unresolved
            created.Add((alert, meter.MeterNumber));
        }

        if (created.Count == 0 && escalated.Count == 0)
        {
            return new AlertEngineRunResult(metersEvaluated, 0, 0, skipped, Array.Empty<AlertEngineChange>());
        }

        IReadOnlyList<NotificationDelivery> deliveries;
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);
        try
        {
            await _db.SaveChangesAsync(ct); // assigns alert ids for the audit entries and notifications

            // Customer for every new alert; zone admins for Critical ones and escalations to Critical.
            var notificationRequests = created
                .Select(c => new AlertNotificationRequest(c.Alert, c.MeterNumber, EscalatedToCritical: false))
                .Concat(escalated
                    .Where(e => e.Alert.Severity == AlertSeverity.Critical && e.From != AlertSeverity.Critical)
                    .Select(e => new AlertNotificationRequest(e.Alert, e.MeterNumber, EscalatedToCritical: true)))
                .ToList();
            deliveries = await _notifications.StageAsync(notificationRequests, nowUtc, ct);

            // Audit entries commit with the alerts (actor "system").
            foreach (var (alert, meterNumber) in created)
            {
                _db.AuditLogs.Add(SystemAudit(
                    AuditActions.AlertCreated, alert, meterNumber, nowUtc,
                    $"{alert.Severity} {alert.Rule} alert raised on {meterNumber}: {alert.Message}",
                    new Dictionary<string, object?>
                    {
                        ["rule"] = alert.Rule,
                        ["severity"] = alert.Severity.ToString(),
                        ["meterNumber"] = meterNumber,
                        ["value"] = alert.Value,
                        ["threshold"] = alert.Threshold
                    }));
            }

            foreach (var (alert, meterNumber, from) in escalated)
            {
                _db.AuditLogs.Add(SystemAudit(
                    AuditActions.AlertEscalated, alert, meterNumber, nowUtc,
                    $"{alert.Rule} alert on {meterNumber} escalated from {from} to {alert.Severity}",
                    new Dictionary<string, object?>
                    {
                        ["rule"] = alert.Rule,
                        ["from"] = from.ToString(),
                        ["to"] = alert.Severity.ToString(),
                        ["meterNumber"] = meterNumber,
                        ["value"] = alert.Value
                    }));
            }

            await _db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            // Another engine run created the same meter+rule alert first; nothing to do.
            await transaction.RollbackAsync(ct);
            _db.ChangeTracker.Clear();
            return new AlertEngineRunResult(metersEvaluated, 0, 0, skipped + created.Count, Array.Empty<AlertEngineChange>());
        }

        // Only after commit: nothing is "sent" for alerts that were rolled back.
        _notifications.LogSimulatedSends(deliveries);

        var changes = created
            .Select(c => new AlertEngineChange(c.Alert.Id, c.Alert.Rule!, c.MeterNumber, c.Alert.Severity.ToString(), false, c.Alert.Message))
            .Concat(escalated.Select(e => new AlertEngineChange(e.Alert.Id, e.Alert.Rule!, e.MeterNumber, e.Alert.Severity.ToString(), true, e.Alert.Message)))
            .ToList();

        return new AlertEngineRunResult(metersEvaluated, created.Count, escalated.Count, skipped, changes);
    }

    private async Task<List<MeterStatsRow>> LoadZoneStatsAsync(
        int zoneId,
        AlertThresholds thresholds,
        DateTime nowUtc,
        CancellationToken ct)
    {
        var windowStart = nowUtc.AddMinutes(-thresholds.WindowMinutes);

        // Per active meter: newest reading, last reading at/before the window start, reading
        // count in the window, and the highest single-interval demand (kW) in the window.
        return await _db.Database.SqlQuery<MeterStatsRow>($"""
            SELECT m."Id" AS "MeterId",
                   m."MeterNumber",
                   m."OwnerId",
                   last.ts AS "LastReadingAt",
                   last.v AS "LatestValue",
                   base.ts AS "BaselineAt",
                   base.v AS "BaselineValue",
                   (SELECT COUNT(*)::int FROM "MeterReadings" r
                     WHERE r."MeterId" = m."Id"
                       AND r."ReadingTimestamp" > {windowStart}
                       AND r."ReadingTimestamp" <= {nowUtc}) AS "ReadingsInWindow",
                   (SELECT ROUND(MAX(x.rate), 4) FROM (
                        SELECT r."ReadingTimestamp" AS ts,
                               (r."ReadingValue" - LAG(r."ReadingValue") OVER w)
                                 / NULLIF(EXTRACT(EPOCH FROM r."ReadingTimestamp" - LAG(r."ReadingTimestamp") OVER w) / 3600.0, 0) AS rate
                        FROM "MeterReadings" r
                        WHERE r."MeterId" = m."Id"
                          AND r."ReadingTimestamp" >= COALESCE(base.ts, {windowStart})
                          AND r."ReadingTimestamp" <= {nowUtc}
                        WINDOW w AS (ORDER BY r."ReadingTimestamp")
                    ) x
                    WHERE x.ts > {windowStart}) AS "PeakDemandKw"
            FROM "Meters" m
            LEFT JOIN LATERAL (
                SELECT r."ReadingTimestamp" AS ts, r."ReadingValue" AS v
                FROM "MeterReadings" r
                WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" <= {nowUtc}
                ORDER BY r."ReadingTimestamp" DESC
                LIMIT 1
            ) last ON TRUE
            LEFT JOIN LATERAL (
                SELECT r."ReadingTimestamp" AS ts, r."ReadingValue" AS v
                FROM "MeterReadings" r
                WHERE r."MeterId" = m."Id" AND r."ReadingTimestamp" <= {windowStart}
                ORDER BY r."ReadingTimestamp" DESC
                LIMIT 1
            ) base ON TRUE
            WHERE m."ZoneId" = {zoneId} AND m."Status" = 'Active'
            ORDER BY m."Id"
            """).ToListAsync(ct);
    }

    private static AuditLog SystemAudit(
        string action,
        Alert alert,
        string meterNumber,
        DateTime nowUtc,
        string description,
        IReadOnlyDictionary<string, object?> metadata) =>
        new AuditEntry(
            action,
            "Alert",
            alert.Id.ToString(),
            description,
            ActorName: SystemActor,
            ActorRole: AuditRoles.System,
            Metadata: metadata).ToEntity(nowUtc);

    private static string Truncate(string value, int maxLength) =>
        value.Length <= maxLength ? value : value[..maxLength];

    private sealed class MeterStatsRow
    {
        public int MeterId { get; set; }
        public string MeterNumber { get; set; } = string.Empty;
        public int OwnerId { get; set; }
        public DateTime? LastReadingAt { get; set; }
        public decimal? LatestValue { get; set; }
        public DateTime? BaselineAt { get; set; }
        public decimal? BaselineValue { get; set; }
        public int ReadingsInWindow { get; set; }
        public decimal? PeakDemandKw { get; set; }

        public MeterWindowStats ToStats() => new(
            MeterId,
            MeterNumber,
            LastReadingAt,
            ReadingsInWindow,
            BaselineAt,
            BaselineValue,
            LatestValue,
            PeakDemandKw);
    }
}
