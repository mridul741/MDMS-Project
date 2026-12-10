namespace MDMS.Domain.Entities;

public sealed class ZoneSetting
{
    public int Id { get; set; }
    public int ZoneId { get; set; }
    public decimal HighConsumptionThreshold { get; set; }
    public decimal LowConsumptionThreshold { get; set; }
    public int AbnormalReadingFrequencyHours { get; set; }
    public int InactiveMeterDurationDays { get; set; }
    public bool EmailEnabled { get; set; } = true;
    public bool SmsEnabled { get; set; } = true;

    // Live alert engine thresholds (see AlertRuleEngine and README "Automatic alerts").

    /// <summary>Rolling window the consumption and frequency rules look at.</summary>
    public int AlertWindowMinutes { get; set; } = 15;
    /// <summary>HIGH_CONSUMPTION when any reading interval's average demand exceeds this (kW).</summary>
    public decimal HighConsumptionKw { get; set; } = 5m;
    /// <summary>LOW_CONSUMPTION when average demand over the window is below this (kW).</summary>
    public decimal LowConsumptionKw { get; set; } = 0.05m;
    /// <summary>ABNORMAL_FREQUENCY when fewer readings than this arrive in the window.</summary>
    public int MinReadingsPerWindow { get; set; } = 15;
    /// <summary>ABNORMAL_FREQUENCY when more readings than this arrive in the window.</summary>
    public int MaxReadingsPerWindow { get; set; } = 600;
    /// <summary>INACTIVE_METER when an active meter has sent no reading for this long.</summary>
    public int InactiveMeterMinutes { get; set; } = 5;

    public uint Version { get; set; }

    public Zone Zone { get; set; } = null!;
}
