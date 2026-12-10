using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;

namespace MDMS.Domain.Tests;

public sealed class AlertRuleEngineTests
{
    private static readonly DateTime Now = new(2026, 12, 10, 12, 0, 0, DateTimeKind.Utc);
    private static readonly AlertThresholds Defaults = AlertThresholds.Default; // 15 min, 5 kW, 0.05 kW, 15..600, 5 min

    /// <summary>A healthy meter: reporting every ~20 s, ~0.6 kW average, 1.2 kW peak.</summary>
    private static MeterWindowStats Healthy(
        DateTime? lastReadingAt = null,
        int readingsInWindow = 45,
        DateTime? baselineAt = null,
        decimal baselineValue = 100m,
        decimal latestValue = 100.15m,
        decimal? peakKw = 1.2m) => new(
        MeterId: 1,
        MeterNumber: "MTR-1001",
        LastReadingAt: lastReadingAt ?? Now.AddSeconds(-10),
        ReadingsInWindow: readingsInWindow,
        BaselineAt: baselineAt ?? Now.AddMinutes(-15).AddSeconds(-10),
        BaselineValue: baselineValue,
        LatestValue: latestValue,
        PeakDemandKw: peakKw);

    [Fact]
    public void Healthy_meter_raises_nothing()
    {
        Assert.Empty(AlertRuleEngine.Evaluate(Healthy(), Defaults, Now));
    }

    [Fact]
    public void Meter_that_never_reported_raises_nothing()
    {
        var stats = new MeterWindowStats(1, "MTR-1001", null, 0, null, null, null, null);
        Assert.Empty(AlertRuleEngine.Evaluate(stats, Defaults, Now));
    }

    [Fact]
    public void Inactive_meter_raises_only_inactive_alert()
    {
        var stats = Healthy(lastReadingAt: Now.AddMinutes(-6), readingsInWindow: 2, peakKw: 99m);

        var alert = Assert.Single(AlertRuleEngine.Evaluate(stats, Defaults, Now));

        Assert.Equal(AlertRules.InactiveMeter, alert.Rule);
        Assert.Equal(6.0m, alert.Value);
        Assert.Equal(5m, alert.Threshold);
        Assert.Equal(AlertSeverity.Low, alert.Severity);
        Assert.Contains("MTR-1001", alert.Message);
    }

    [Theory]
    [InlineData(5, AlertSeverity.Low)]
    [InlineData(14, AlertSeverity.Low)]
    [InlineData(15, AlertSeverity.Medium)]
    [InlineData(30, AlertSeverity.High)]
    [InlineData(60, AlertSeverity.Critical)]
    public void Inactive_severity_grows_with_silence(int silentMinutes, AlertSeverity expected)
    {
        var stats = Healthy(lastReadingAt: Now.AddMinutes(-silentMinutes));
        Assert.Equal(expected, AlertRuleEngine.Evaluate(stats, Defaults, Now).Single().Severity);
    }

    [Fact]
    public void Spike_above_limit_raises_high_consumption()
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Healthy(peakKw: 7m), Defaults, Now));

        Assert.Equal(AlertRules.HighConsumption, alert.Rule);
        Assert.Equal(7m, alert.Value);
        Assert.Equal(5m, alert.Threshold);
        Assert.Equal(AlertSeverity.Medium, alert.Severity);
    }

    [Fact]
    public void Demand_exactly_at_limit_is_not_high()
    {
        Assert.Empty(AlertRuleEngine.Evaluate(Healthy(peakKw: 5m), Defaults, Now));
    }

    [Theory]
    [InlineData("5.5", AlertSeverity.Low)]
    [InlineData("6", AlertSeverity.Medium)]
    [InlineData("7.5", AlertSeverity.High)]
    [InlineData("10", AlertSeverity.Critical)]
    public void High_consumption_severity_by_ratio(string valueKw, AlertSeverity expected)
    {
        Assert.Equal(expected, AlertRuleEngine.HighConsumptionSeverity(decimal.Parse(valueKw), 5m));
    }

    [Fact]
    public void Reporting_meter_with_no_consumption_raises_low_consumption()
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Healthy(latestValue: 100m), Defaults, Now));

        Assert.Equal(AlertRules.LowConsumption, alert.Rule);
        Assert.Equal(0m, alert.Value);
        Assert.Equal(AlertSeverity.High, alert.Severity);
    }

    [Theory]
    [InlineData("0", AlertSeverity.High)]
    [InlineData("0.02", AlertSeverity.Medium)]
    [InlineData("0.04", AlertSeverity.Low)]
    public void Low_consumption_severity(string valueKw, AlertSeverity expected)
    {
        Assert.Equal(expected, AlertRuleEngine.LowConsumptionSeverity(decimal.Parse(valueKw), 0.05m));
    }

    [Fact]
    public void Meter_that_just_came_online_is_not_judged_on_low_use_or_few_readings()
    {
        // Last reading before this window is two days old: the meter only just (re)started.
        var stats = Healthy(baselineAt: Now.AddDays(-2), readingsInWindow: 3, latestValue: 100m);
        Assert.Empty(AlertRuleEngine.Evaluate(stats, Defaults, Now));
    }

    [Theory]
    [InlineData(12, AlertSeverity.Low)]
    [InlineData(6, AlertSeverity.Medium)]
    [InlineData(3, AlertSeverity.High)]
    public void Too_few_readings_raise_abnormal_frequency(int readings, AlertSeverity expected)
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Healthy(readingsInWindow: readings), Defaults, Now));

        Assert.Equal(AlertRules.AbnormalFrequency, alert.Rule);
        Assert.Equal(readings, alert.Value);
        Assert.Equal(15m, alert.Threshold);
        Assert.Equal(expected, alert.Severity);
        Assert.Contains("only", alert.Message);
    }

    [Theory]
    [InlineData(700, AlertSeverity.Low)]
    [InlineData(900, AlertSeverity.Medium)]
    [InlineData(1200, AlertSeverity.High)]
    public void Too_many_readings_raise_abnormal_frequency(int readings, AlertSeverity expected)
    {
        var alert = Assert.Single(AlertRuleEngine.Evaluate(Healthy(readingsInWindow: readings), Defaults, Now));

        Assert.Equal(AlertRules.AbnormalFrequency, alert.Rule);
        Assert.Equal(600m, alert.Threshold);
        Assert.Equal(expected, alert.Severity);
        Assert.Contains("at most", alert.Message);
    }

    [Fact]
    public void Several_rules_can_fire_for_one_meter()
    {
        var rules = AlertRuleEngine.Evaluate(Healthy(peakKw: 12m, readingsInWindow: 4), Defaults, Now)
            .Select(a => a.Rule)
            .ToList();

        Assert.Equal(new[] { AlertRules.HighConsumption, AlertRules.AbnormalFrequency }, rules);
    }

    [Fact]
    public void Zone_thresholds_are_applied()
    {
        var strict = AlertThresholds.From(new ZoneSetting
        {
            AlertWindowMinutes = 15,
            HighConsumptionKw = 1m,
            LowConsumptionKw = 0.05m,
            MinReadingsPerWindow = 15,
            MaxReadingsPerWindow = 600,
            InactiveMeterMinutes = 5
        });

        var alert = Assert.Single(AlertRuleEngine.Evaluate(Healthy(peakKw: 1.2m), strict, Now));
        Assert.Equal(AlertRules.HighConsumption, alert.Rule);
        Assert.Equal(1m, alert.Threshold);
    }

    [Fact]
    public void Missing_or_invalid_zone_settings_fall_back_to_defaults()
    {
        Assert.Equal(AlertThresholds.Default, AlertThresholds.From(null));

        var fixedUp = AlertThresholds.From(new ZoneSetting
        {
            AlertWindowMinutes = 0,
            HighConsumptionKw = -1m,
            LowConsumptionKw = 0m,
            MinReadingsPerWindow = 50,
            MaxReadingsPerWindow = 10,
            InactiveMeterMinutes = 0
        });

        Assert.Equal(15, fixedUp.WindowMinutes);
        Assert.Equal(5m, fixedUp.HighConsumptionKw);
        Assert.Equal(0.05m, fixedUp.LowConsumptionKw);
        Assert.Equal(50, fixedUp.MinReadingsPerWindow);
        Assert.Equal(50, fixedUp.MaxReadingsPerWindow); // never below the minimum
        Assert.Equal(5, fixedUp.InactiveMeterMinutes);
    }

    [Fact]
    public void Severity_rank_orders_low_to_critical()
    {
        var ordered = new[] { AlertSeverity.Critical, AlertSeverity.Low, AlertSeverity.High, AlertSeverity.Medium }
            .OrderBy(AlertRuleEngine.Rank)
            .ToArray();
        Assert.Equal(new[] { AlertSeverity.Low, AlertSeverity.Medium, AlertSeverity.High, AlertSeverity.Critical }, ordered);
    }

    [Theory]
    [InlineData("Warning", new[] { AlertSeverity.High, AlertSeverity.Medium })]
    [InlineData("info", new[] { AlertSeverity.Low })]
    [InlineData("critical", new[] { AlertSeverity.Critical })]
    [InlineData("Medium", new[] { AlertSeverity.Medium })]
    public void Severity_filter_accepts_current_and_legacy_names(string filter, AlertSeverity[] expected)
    {
        Assert.Equal(expected, AlertSeverities.ParseFilter(filter));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("All")]
    [InlineData("bogus")]
    public void Severity_filter_ignores_empty_or_unknown(string? filter)
    {
        Assert.Null(AlertSeverities.ParseFilter(filter));
    }
}
