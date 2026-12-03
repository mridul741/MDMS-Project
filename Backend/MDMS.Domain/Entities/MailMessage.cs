namespace MDMS.Domain.Entities;

public sealed class MailMessage
{
    public int Id { get; set; }
    public string To { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;
    public string? Link { get; set; }
    public string Type { get; set; } = "credentials";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
