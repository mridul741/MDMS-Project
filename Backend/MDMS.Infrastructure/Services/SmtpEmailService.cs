using System.Collections.Concurrent;
using System.Net;
using System.Net.Mail;
using MDMS.Application.Interfaces;
using MDMS.Application.Settings;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MDMS.Infrastructure.Services;

public sealed class InMemoryDevMailboxService : IDevMailboxService
{
    private readonly ConcurrentQueue<DevMailItem> _queue = new();
    private int _sequence;

    public DevMailItem Enqueue(string to, string subject, string body, string? link = null, string type = "credentials")
    {
        var item = new DevMailItem(
            $"MAIL-{Interlocked.Increment(ref _sequence)}",
            to,
            subject,
            body,
            link,
            string.IsNullOrWhiteSpace(type) ? "credentials" : type,
            DateTime.UtcNow.ToString("O"));
        _queue.Enqueue(item);
        return item;
    }

    public IReadOnlyList<DevMailItem> GetAll() => _queue.Reverse().ToList();
}

public sealed class SmtpEmailService : IEmailService
{
    private readonly SmtpSettings _smtp;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<SmtpEmailService> _logger;
    private readonly IDevMailboxService _devMailbox;

    public SmtpEmailService(
        IOptions<SmtpSettings> smtp,
        IHostEnvironment environment,
        ILogger<SmtpEmailService> logger,
        IDevMailboxService devMailbox)
    {
        _smtp = smtp.Value;
        _environment = environment;
        _logger = logger;
        _devMailbox = devMailbox;
    }

    public Task SendPasswordResetEmailAsync(
        string toEmail,
        string recipientName,
        string resetToken,
        CancellationToken ct = default)
    {
        var subject = "MDMS — Reset Your Password";
        var body = $"Hello {recipientName},\n\nUse the single-use reset token below to reset your MDMS password:\n\n{resetToken}\n\nIf you did not request this, ignore this email.";
        var link = $"/reset-password/{Uri.EscapeDataString(resetToken)}?email={Uri.EscapeDataString(toEmail)}";
        return SendAsync(toEmail, subject, body, "password-reset", link, ct);
    }

    public Task SendNotificationEmailAsync(
        string toEmail,
        string recipientName,
        string subject,
        string body,
        CancellationToken ct = default) =>
        SendAsync(
            toEmail,
            subject,
            $"Hello {recipientName},\n\n{body}",
            "CustomerNotification",
            ct);

    public Task SendAccountSetupEmailAsync(
        string toEmail,
        string recipientName,
        string setupToken,
        CancellationToken ct = default)
    {
        var subject = "MDMS — Complete Your Account Setup";
        var body = $"Hello {recipientName},\n\nYour MDMS account has been provisioned. Use this single-use setup token to set your password:\n\n{setupToken}";
        var link = $"/reset-password/{Uri.EscapeDataString(setupToken)}?email={Uri.EscapeDataString(toEmail)}";
        return SendAsync(toEmail, subject, body, "credentials", link, ct);
    }

    private async Task SendAsync(
        string toEmail,
        string subject,
        string body,
        string emailType,
        string? link,
        CancellationToken ct)
    {
        if (_environment.IsDevelopment())
        {
            _devMailbox.Enqueue(toEmail, subject, body, link, emailType);
        }

        var isConfigured = !string.IsNullOrWhiteSpace(_smtp.Host)
            && !string.IsNullOrWhiteSpace(_smtp.SenderEmail)
            && !string.IsNullOrWhiteSpace(_smtp.Username)
            && !_smtp.Username.Contains("CHANGE_ME", StringComparison.OrdinalIgnoreCase);

        if (!isConfigured)
        {
            if (_environment.IsDevelopment())
            {
                _logger.LogInformation(
                    "SMTP not configured in Development; simulated {EmailType} email to {Recipient} (added to Dev Mailbox).",
                    emailType,
                    toEmail);
                return;
            }

            throw new InvalidOperationException("SMTP settings are not configured.");
        }

        using var message = new MailMessage(_smtp.SenderEmail, toEmail, subject, body);
        using var client = new SmtpClient(_smtp.Host, _smtp.Port)
        {
            EnableSsl = _smtp.EnableSsl,
            Credentials = new NetworkCredential(_smtp.Username, _smtp.Password)
        };

        await client.SendMailAsync(message, ct);
    }
}
