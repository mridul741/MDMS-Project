using MDMS.Domain.Entities;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

/// <summary>
/// Each alert rule, evaluated against non-default zone thresholds, with a case that triggers and
/// one that does not (spec: "each with triggering and non-triggering cases, using zone thresholds").
/// </summary>
public sealed class ZoneThresholdRuleTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);

    /// <summary>A zone with stricter limits than the defaults.</summary>
    private static readonly AlertThresholds Zone = AlertThresholds.From(new ZoneSetting
    {
        AlertWindowMinutes = 10,
        HighConsumptionKw = 3m,
        LowConsumptionKw = 0.1m,
        MinReadingsPerWindow = 20,
        MaxReadingsPerWindow = 200,
        InactiveMeterMinutes = 8
    });

    /// <summary>
    /// A meter that reported right before the 10-minute window and 30 s ago, with the given
    /// average demand, interval peak and reading count.
    /// </summary>
    private static MeterWindowStats Stats(
        decimal averageKw = 0.6m,
        decimal peakKw = 1.0m,
        int readings = 60,
        double silentMinutes = 0.5)
    {
        var last = Now.AddMinutes(-silentMinutes);
        var baselineAt = Now.AddMinutes(-10).AddSeconds(-20);
        var hours = (decimal)(last - baselineAt).TotalHours;
        return new MeterWindowStats(
            MeterId: 7,
            MeterNumber: "MTR-1007",
            LastReadingAt: last,
            ReadingsInWindow: readings,
            BaselineAt: baselineAt,
            BaselineValue: 500m,
            LatestValue: 500m + averageKw * hours,
            PeakDemandKw: peakKw);
    }

    private static IReadOnlyList<string> Rules(MeterWindowStats stats) =>
        AlertRuleEngine.Evaluate(stats, Zone, Now).Select(a => a.Rule).ToList();

    [Fact]
    public void Healthy_meter_triggers_nothing_under_zone_thresholds() =>
        Assert.Empty(Rules(Stats()));

    // ---- HIGH_CONSUMPTION: peak interval demand > zone HighConsumptionKw (3 kW) ----

    [Fact]
    public void High_consumption_triggers_above_the_zone_limit()
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Stats(peakKw: 3.5m), Zone, Now));
        Assert.Equal(AlertRules.HighConsumption, alert.Rule);
        Assert.Equal(3.5m, alert.Value);
        Assert.Equal(3m, alert.Threshold);
    }

    [Theory]
    [InlineData("2.99")]
    [InlineData("3")]
    public void High_consumption_does_not_trigger_at_or_below_the_zone_limit(string peakKw) =>
        Assert.DoesNotContain(AlertRules.HighConsumption, Rules(Stats(peakKw: decimal.Parse(peakKw))));

    [Fact]
    public void Zone_limit_applies_even_where_the_default_would_not_fire()
    {
        // 4 kW is under the default 5 kW limit, but over this zone's 3 kW.
        Assert.Empty(AlertRuleEngine.Evaluate(Stats(peakKw: 4m), AlertThresholds.Default, Now));
        Assert.Contains(AlertRules.HighConsumption, Rules(Stats(peakKw: 4m)));
    }

    // ---- LOW_CONSUMPTION: window average < zone LowConsumptionKw (0.1 kW) ----

    [Fact]
    public void Low_consumption_triggers_below_the_zone_minimum()
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Stats(averageKw: 0.05m), Zone, Now));
        Assert.Equal(AlertRules.LowConsumption, alert.Rule);
        Assert.Equal(0.1m, alert.Threshold);
        Assert.InRange(alert.Value, 0.0499m, 0.0501m);
    }

    [Theory]
    [InlineData("0.1")]
    [InlineData("0.4")]
    public void Low_consumption_does_not_trigger_at_or_above_the_zone_minimum(string averageKw) =>
        Assert.DoesNotContain(AlertRules.LowConsumption, Rules(Stats(averageKw: decimal.Parse(averageKw))));

    // ---- ABNORMAL_FREQUENCY: readings outside [20, 200] in the zone's 10-minute window ----

    [Theory]
    [InlineData(10, 20)]   // too few  → threshold is the minimum
    [InlineData(250, 200)] // too many → threshold is the maximum
    public void Abnormal_frequency_triggers_outside_the_zone_range(int readings, int threshold)
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Stats(readings: readings), Zone, Now));
        Assert.Equal(AlertRules.AbnormalFrequency, alert.Rule);
        Assert.Equal(readings, alert.Value);
        Assert.Equal(threshold, alert.Threshold);
    }

    [Theory]
    [InlineData(20)]
    [InlineData(60)]
    [InlineData(200)]
    public void Abnormal_frequency_does_not_trigger_inside_the_zone_range(int readings) =>
        Assert.DoesNotContain(AlertRules.AbnormalFrequency, Rules(Stats(readings: readings)));

    // ---- INACTIVE_METER: no reading for zone InactiveMeterMinutes (8 min) ----

    [Fact]
    public void Inactive_meter_triggers_after_the_zone_silence_limit()
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Stats(silentMinutes: 8), Zone, Now));
        Assert.Equal(AlertRules.InactiveMeter, alert.Rule);
        Assert.Equal(8m, alert.Threshold);
    }

    [Fact]
    public void Inactive_meter_does_not_trigger_before_the_zone_silence_limit() =>
        Assert.DoesNotContain(AlertRules.InactiveMeter, Rules(Stats(silentMinutes: 7.9)));
}
