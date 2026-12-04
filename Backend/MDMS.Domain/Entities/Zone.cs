using MDMS.Domain.Enums;

namespace MDMS.Domain.Entities;

public sealed class Zone
{
    public int Id { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Location { get; set; } = string.Empty;
    public string Pincode { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int? AssignedAdminId { get; set; }
    public EntityStatus Status { get; set; } = EntityStatus.Active;
    public double? Latitude { get; set; }
    public double? Longitude { get; set; }
    public uint Version { get; set; }

    public User? AssignedAdmin { get; set; }
    public ICollection<User> Users { get; set; } = new List<User>();
    public ICollection<Meter> Meters { get; set; } = new List<Meter>();
    public ICollection<Alert> Alerts { get; set; } = new List<Alert>();
    public ZoneSetting? Setting { get; set; }
}
