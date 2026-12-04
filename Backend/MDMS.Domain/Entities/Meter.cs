using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Meter
{
    public int Id { get; set; }
    public string MeterNumber { get; set; } = string.Empty;
    public int OwnerId { get; set; }
    public int ZoneId { get; set; }
    public string Address { get; set; } = string.Empty;
    public EntityStatus Status { get; set; } = EntityStatus.Active;
    public decimal LastReading { get; set; }
    public DateTime InstalledDate { get; set; }
    public string TariffCategory { get; set; } = string.Empty;
    public uint Version { get; set; }

    public User Owner { get; set; } = null!;
    public Zone Zone { get; set; } = null!;
    public ICollection<MeterReading> Readings { get; set; } = new List<MeterReading>();
    public ICollection<Bill> Bills { get; set; } = new List<Bill>();
    public ICollection<Alert> Alerts { get; set; } = new List<Alert>();
}
