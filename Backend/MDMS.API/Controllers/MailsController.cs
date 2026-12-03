using MDMS.Domain.Entities;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class MailsController : ControllerBase
{
    private readonly MdmsDbContext _db;

    public MailsController(MdmsDbContext db)
    {
        _db = db;
    }

    public sealed record CreateMailRequest(string To, string Subject, string Body, string? Link, string? Type);

    [HttpGet]
    public async Task<IActionResult> GetMails(CancellationToken cancellationToken)
    {
        var mails = await _db.MailMessages
            .OrderByDescending(m => m.CreatedAtUtc)
            .Take(100)
            .Select(m => new
            {
                id = m.Id.ToString(),
                to = m.To,
                subject = m.Subject,
                body = m.Body,
                link = m.Link,
                type = m.Type,
                createdAt = m.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return Ok(mails);
    }

    [HttpPost]
    public async Task<IActionResult> CreateMail([FromBody] CreateMailRequest request, CancellationToken cancellationToken)
    {
        var entity = new MailMessage
        {
            To = request.To,
            Subject = request.Subject,
            Body = request.Body,
            Link = request.Link,
            Type = string.IsNullOrWhiteSpace(request.Type) ? "credentials" : request.Type,
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.MailMessages.Add(entity);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new
        {
            id = entity.Id.ToString(),
            to = entity.To,
            subject = entity.Subject,
            body = entity.Body,
            link = entity.Link,
            type = entity.Type,
            createdAt = entity.CreatedAtUtc
        });
    }
}
