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
    public uint Version { get; set; }

    public Zone Zone { get; set; } = null!;
}
