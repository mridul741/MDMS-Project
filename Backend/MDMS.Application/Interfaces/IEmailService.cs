namespace MDMS.Application.Interfaces;

public interface IEmailService
{
    Task SendNotificationEmailAsync(
        string toEmail,
        string recipientName,
        string subject,
        string body,
        CancellationToken ct = default);
    Task SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken, CancellationToken ct = default);
    Task SendAccountSetupEmailAsync(string toEmail, string recipientName, string setupToken, CancellationToken ct = default);
}
