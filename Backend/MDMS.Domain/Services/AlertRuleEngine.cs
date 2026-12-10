using System.Globalization;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;

namespace MDMS.Domain.Services;

/// <summary>Rule codes stored in Alert.Rule.</summary>
public static class AlertRules
{
    public const string HighConsumption = "HIGH_CONSUMPTION";
    public const string LowConsumption = "LOW_CONSUMPTION";
    public const string AbnormalFrequency = "ABNORMAL_FREQUENCY";
    public const string InactiveMeter = "INACTIVE_METER";

    public static readonly IReadOnlyList<string> All =
        new[] { HighConsumption, LowConsumption, AbnormalFrequency, InactiveMeter };
}

/// <summary>Per-zone thresholds for the live alert rules.</summary>
public sealed record AlertThresholds(
    int WindowMinutes,
    decimal HighConsumptionKw,
    decimal LowConsumptionKw,
    int MinReadingsPerWindow,
    int MaxReadingsPerWindow,
    int InactiveMeterMinutes)
{
    public static AlertThresholds Default { get; } = new(15, 5m, 0.05m, 15, 600, 5);

    /// <summary>Zone settings with any missing or non-positive value replaced by the default.</summary>
    public static AlertThresholds From(ZoneSetting? setting)
    {
        if (setting is null)
        {
            return Default;
        }

        var d = Default;
        var min = setting.MinReadingsPerWindow > 0 ? setting.MinReadingsPerWindow : d.MinReadingsPerWindow;
        var max = setting.MaxReadingsPerWindow > 0 ? setting.MaxReadingsPerWindow : d.MaxReadingsPerWindow;
        return new AlertThresholds(
            setting.AlertWindowMinutes > 0 ? setting.AlertWindowMinutes : d.WindowMinutes,
            setting.HighConsumptionKw > 0 ? setting.HighConsumptionKw : d.HighConsumptionKw,
            setting.LowConsumptionKw > 0 ? setting.LowConsumptionKw : d.LowConsumptionKw,
            min,
            Math.Max(min, max),
            setting.InactiveMeterMinutes > 0 ? setting.InactiveMeterMinutes : d.InactiveMeterMinutes);
    }
}

/// <summary>What the database knows about one meter's recent readings, measured at "now".</summary>
/// <param name="LastReadingAt">Newest reading time (null if the meter never reported).</param>
/// <param name="ReadingsInWindow">Readings in (now - window, now].</param>
/// <param name="BaselineAt">Last reading at or before the window start.</param>
/// <param name="BaselineValue">Register value of that baseline reading.</param>
/// <param name="LatestValue">Register value of the newest reading.</param>
/// <param name="PeakDemandKw">
/// Highest average demand of any single reading interval ending in the window
/// (kWh in the interval ÷ interval length in hours).
/// </param>
public sealed record MeterWindowStats(
    int MeterId,
    string MeterNumber,
    DateTime? LastReadingAt,
    int ReadingsInWindow,
    DateTime? BaselineAt,
    decimal? BaselineValue,
    decimal? LatestValue,
    decimal? PeakDemandKw);

/// <summary>An alert the rules say should exist for a meter right now.</summary>
public sealed record AlertCandidate(
    string Rule,
    AlertSeverity Severity,
    decimal Value,
    decimal Threshold,
    string Type,
    string Title,
    string Message);

/// <summary>
/// Pure alert rules: given one meter's window statistics and its zone thresholds, returns the
/// alerts that should be open. No I/O and no clock — callers pass "now" in.
///
/// Rules
/// - INACTIVE_METER: no reading for InactiveMeterMinutes. When it fires, the other rules are
///   skipped for that meter (no data to judge them on).
/// - HIGH_CONSUMPTION: the highest single-interval demand in the window (kW) is above
///   HighConsumptionKw — catches consumption spikes.
/// - LOW_CONSUMPTION: average demand across the window (kW) is below LowConsumptionKw while
///   the meter keeps reporting — e.g. a stuck register or bypassed meter.
/// - ABNORMAL_FREQUENCY: more than MaxReadingsPerWindow or fewer than MinReadingsPerWindow
///   readings arrived in the window.
/// Low consumption and "too few readings" are only judged when the meter was already
/// reporting before the window started, so a meter that just came online is not flagged.
/// </summary>
public static class AlertRuleEngine
{
    public static IReadOnlyList<AlertCandidate> Evaluate(
        MeterWindowStats stats,
        AlertThresholds thresholds,
        DateTime nowUtc)
    {
        if (stats.LastReadingAt is not { } lastReadingAt)
        {
            return Array.Empty<AlertCandidate>();
        }

        var silentMinutes = (decimal)Math.Max(0, (nowUtc - lastReadingAt).TotalMinutes);
        if (silentMinutes >= thresholds.InactiveMeterMinutes)
        {
            return new[] { Inactive(stats, silentMinutes, thresholds.InactiveMeterMinutes) };
        }

        var candidates = new List<AlertCandidate>();
        var window = TimeSpan.FromMinutes(thresholds.WindowMinutes);
        var windowStart = nowUtc - window;
        var reportingBeforeWindow = stats.BaselineAt is { } baselineAt && windowStart - baselineAt <= window;

        if (stats.PeakDemandKw is { } peakKw && peakKw > thresholds.HighConsumptionKw)
        {
            candidates.Add(High(stats, peakKw, thresholds.HighConsumptionKw));
        }

        if (reportingBeforeWindow &&
            stats.BaselineAt is { } since &&
            stats.BaselineValue is { } baselineValue &&
            stats.LatestValue is { } latestValue)
        {
            var hours = (decimal)(lastReadingAt - since).TotalHours;
            if (hours > 0)
            {
                var averageKw = Math.Max(0m, latestValue - baselineValue) / hours;
                if (averageKw < thresholds.LowConsumptionKw)
                {
                    candidates.Add(Low(stats, averageKw, thresholds.LowConsumptionKw, thresholds.WindowMinutes));
                }
            }
        }

        if (stats.ReadingsInWindow > thresholds.MaxReadingsPerWindow)
        {
            candidates.Add(TooMany(stats, thresholds));
        }
        else if (reportingBeforeWindow && stats.ReadingsInWindow < thresholds.MinReadingsPerWindow)
        {
            candidates.Add(TooFew(stats, thresholds));
        }

        return candidates;
    }

    // --- Severity mapping (documented in README "Automatic alerts") -----------------------

    /// <summary>HIGH_CONSUMPTION: ≥2× threshold Critical, ≥1.5× High, ≥1.2× Medium, otherwise Low.</summary>
    public static AlertSeverity HighConsumptionSeverity(decimal valueKw, decimal thresholdKw)
    {
        var ratio = thresholdKw > 0 ? valueKw / thresholdKw : decimal.MaxValue;
        return ratio >= 2m ? AlertSeverity.Critical
            : ratio >= 1.5m ? AlertSeverity.High
            : ratio >= 1.2m ? AlertSeverity.Medium
            : AlertSeverity.Low;
    }

    /// <summary>LOW_CONSUMPTION: no consumption at all High, ≤ half the threshold Medium, otherwise Low.</summary>
    public static AlertSeverity LowConsumptionSeverity(decimal valueKw, decimal thresholdKw)
    {
        return valueKw <= 0m ? AlertSeverity.High
            : valueKw <= thresholdKw / 2m ? AlertSeverity.Medium
            : AlertSeverity.Low;
    }

    /// <summary>
    /// ABNORMAL_FREQUENCY, too few: ≤25% of the minimum High, ≤50% Medium, otherwise Low.
    /// Too many: ≥2× the maximum High, ≥1.5× Medium, otherwise Low.
    /// </summary>
    public static AlertSeverity FrequencySeverity(int readings, int min, int max)
    {
        if (readings > max)
        {
            var ratio = (decimal)readings / max;
            return ratio >= 2m ? AlertSeverity.High : ratio >= 1.5m ? AlertSeverity.Medium : AlertSeverity.Low;
        }

        var share = min > 0 ? (decimal)readings / min : 1m;
        return share <= 0.25m ? AlertSeverity.High : share <= 0.5m ? AlertSeverity.Medium : AlertSeverity.Low;
    }

    /// <summary>INACTIVE_METER: silent ≥12× threshold Critical, ≥6× High, ≥3× Medium, otherwise Low.</summary>
    public static AlertSeverity InactiveSeverity(decimal silentMinutes, int thresholdMinutes)
    {
        var ratio = thresholdMinutes > 0 ? silentMinutes / thresholdMinutes : decimal.MaxValue;
        return ratio >= 12m ? AlertSeverity.Critical
            : ratio >= 6m ? AlertSeverity.High
            : ratio >= 3m ? AlertSeverity.Medium
            : AlertSeverity.Low;
    }

    /// <summary>Orders severities for escalation: Low &lt; Medium &lt; High &lt; Critical.</summary>
    public static int Rank(AlertSeverity severity) => severity switch
    {
        AlertSeverity.Low => 1,
        AlertSeverity.Medium => 2,
        AlertSeverity.High => 3,
        AlertSeverity.Critical => 4,
        _ => 0
    };

    // --- Candidate builders ------------------------------------------------------------------

    private static AlertCandidate Inactive(MeterWindowStats s, decimal silentMinutes, int thresholdMinutes) => new(
        AlertRules.InactiveMeter,
        InactiveSeverity(silentMinutes, thresholdMinutes),
        Math.Round(silentMinutes, 1),
        thresholdMinutes,
        "Connectivity",
        "Meter inactive",
        $"{s.MeterNumber} has sent no reading for {FormatMinutes(silentMinutes)} (limit {thresholdMinutes} min).");

    private static AlertCandidate High(MeterWindowStats s, decimal peakKw, decimal thresholdKw) => new(
        AlertRules.HighConsumption,
        HighConsumptionSeverity(peakKw, thresholdKw),
        Math.Round(peakKw, 3),
        thresholdKw,
        "Threshold",
        "High consumption",
        $"{s.MeterNumber} drew {Number(peakKw, 2)} kW, above the zone limit of {Number(thresholdKw, 2)} kW.");

    private static AlertCandidate Low(MeterWindowStats s, decimal averageKw, decimal thresholdKw, int windowMinutes) => new(
        AlertRules.LowConsumption,
        LowConsumptionSeverity(averageKw, thresholdKw),
        Math.Round(averageKw, 4),
        thresholdKw,
        "Threshold",
        "Low consumption",
        $"{s.MeterNumber} averaged {Number(averageKw, 3)} kW over the last {windowMinutes} min, below the zone minimum of {Number(thresholdKw, 3)} kW.");

    private static AlertCandidate TooMany(MeterWindowStats s, AlertThresholds t) => new(
        AlertRules.AbnormalFrequency,
        FrequencySeverity(s.ReadingsInWindow, t.MinReadingsPerWindow, t.MaxReadingsPerWindow),
        s.ReadingsInWindow,
        t.MaxReadingsPerWindow,
        "Connectivity",
        "Abnormal reading frequency",
        $"{s.MeterNumber} sent {s.ReadingsInWindow} readings in {t.WindowMinutes} min (expected at most {t.MaxReadingsPerWindow}).");

    private static AlertCandidate TooFew(MeterWindowStats s, AlertThresholds t) => new(
        AlertRules.AbnormalFrequency,
        FrequencySeverity(s.ReadingsInWindow, t.MinReadingsPerWindow, t.MaxReadingsPerWindow),
        s.ReadingsInWindow,
        t.MinReadingsPerWindow,
        "Connectivity",
        "Abnormal reading frequency",
        $"{s.MeterNumber} sent only {s.ReadingsInWindow} readings in {t.WindowMinutes} min (expected at least {t.MinReadingsPerWindow}).");

    private static string Number(decimal value, int decimals) =>
        Math.Round(value, decimals).ToString($"F{decimals}", CultureInfo.InvariantCulture);

    private static string FormatMinutes(decimal minutes) =>
        minutes >= 120m
            ? $"{Number(minutes / 60m, 1)} h"
            : $"{Number(minutes, 1)} min";
}

/// <summary>Severity names accepted by alert filters, including the legacy UI names.</summary>
public static class AlertSeverities
{
    /// <summary>
    /// "Critical"/"High"/"Medium"/"Low" map to themselves; legacy "Warning" means High or Medium
    /// and "Info" means Low. Returns null for empty/"All"/unknown (no filter).
    /// </summary>
    public static AlertSeverity[]? ParseFilter(string? value)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text) || text.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        if (text.Equals("Warning", StringComparison.OrdinalIgnoreCase))
        {
            return new[] { AlertSeverity.High, AlertSeverity.Medium };
        }

        if (text.Equals("Info", StringComparison.OrdinalIgnoreCase))
        {
            return new[] { AlertSeverity.Low };
        }

        return Enum.TryParse<AlertSeverity>(text, ignoreCase: true, out var parsed) && Enum.IsDefined(parsed)
            ? new[] { parsed }
            : null;
    }
}
