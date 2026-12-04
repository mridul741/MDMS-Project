namespace MDMS.Application.Interfaces;

public interface IEmailService
{
    Task SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken, CancellationToken ct = default);
    Task SendAccountSetupEmailAsync(string toEmail, string recipientName, string setupToken, CancellationToken ct = default);
}
