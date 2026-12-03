using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class NotificationsController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly MdmsDbContext _db;

    public NotificationsController(IEndUserReadService endUserReadService, MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] int? userId,
        [FromQuery] bool unreadOnly = false,
        CancellationToken cancellationToken = default)
    {
        if (!userId.HasValue && int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var sessionUserId))
        {
            userId = sessionUserId;
        }

        var query = _db.Notifications
            .AsNoTracking()
            .Include(n => n.User)
            .AsQueryable();

        if (userId.HasValue)
        {
            query = query.Where(n => n.UserId == userId.Value);
        }

        if (unreadOnly)
        {
            query = query.Where(n => !n.IsRead);
        }

        var items = await query
            .OrderByDescending(n => n.Timestamp)
            .Select(n => new
            {
                id = n.Id.ToString(),
                userId = n.UserId.ToString(),
                zoneId = n.User.ZoneId.HasValue ? n.User.ZoneId.Value.ToString() : "",
                title = n.Title,
                message = n.Message,
                type = n.Category.ToString(),
                read = n.IsRead,
                createdAt = n.Timestamp.ToString("O")
            })
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    [Authorize]
    [HttpPatch("{id:int}/read")]
    public async Task<IActionResult> MarkAsRead(int id, CancellationToken cancellationToken)
    {
        var notification = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == id, cancellationToken);
        if (notification is null)
        {
            return NotFound(new { message = $"Notification {id} was not found." });
        }

        if (int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var sessionUserId) &&
            notification.UserId != sessionUserId)
        {
            return Forbid();
        }

        notification.IsRead = true;
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { id = notification.Id, isRead = true });
    }

    [Authorize]
    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllAsRead(CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var sessionUserId))
        {
            return Unauthorized();
        }

        var unread = await _db.Notifications
            .Where(n => n.UserId == sessionUserId && !n.IsRead)
            .ToListAsync(cancellationToken);

        foreach (var n in unread)
        {
            n.IsRead = true;
        }
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { updatedCount = unread.Count });
    }
}
