namespace MDMS.Application.Interfaces;

public sealed record DevMailItem(
    string Id,
    string To,
    string Subject,
    string Body,
    string? Link,
    string Type,
    string CreatedAt);

public interface IDevMailboxService
{
    DevMailItem Enqueue(string to, string subject, string body, string? link = null, string type = "credentials");
    IReadOnlyList<DevMailItem> GetAll();
}

public interface IEmailService
{
    Task SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken, CancellationToken ct = default);
    Task SendAccountSetupEmailAsync(string toEmail, string recipientName, string setupToken, CancellationToken ct = default);
}
