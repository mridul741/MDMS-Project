namespace MDMS.Domain.Entities;

public sealed class EnterpriseSetting
{
    public int Id { get; set; }
    public int DataRetentionDays { get; set; }
    public int AutoLogoutMinutes { get; set; }
    public int AuditLogRetentionDays { get; set; }
    public string TimeZone { get; set; } = "Asia/Kolkata";
    public string DefaultLanguage { get; set; } = "en-IN";
    public string Currency { get; set; } = "INR";
    /// <summary>How dates are shown across the app: one of EnterpriseDateFormats.All.</summary>
    public string DateFormat { get; set; } = EnterpriseDateFormats.Default;
    public bool DefaultEmailNotifications { get; set; } = true;
    public bool DefaultSmsNotifications { get; set; } = true;
    public uint Version { get; set; }
}
