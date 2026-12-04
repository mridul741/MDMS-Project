using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class NotificationsController : ControllerBase
{
    private readonly IOperationsService _operationsService;
    private readonly ICurrentUserService _currentUser;

    public NotificationsController(IOperationsService operationsService, ICurrentUserService currentUser)
    {
        _operationsService = operationsService;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetNotifications(
        [FromQuery] bool unreadOnly = false,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var feed = await _operationsService.GetNotificationFeedAsync(user.DomainUserId, unreadOnly, cancellationToken);
        return Ok(feed);
    }

    [HttpPatch("{id:int}/read")]
    public async Task<IActionResult> MarkRead(int id, CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        await _operationsService.MarkNotificationReadAsync(id, user.DomainUserId, cancellationToken);
        return Ok(new { id, isRead = true });
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllRead(CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var updatedCount = await _operationsService.MarkAllNotificationsReadAsync(user.DomainUserId, cancellationToken);
        return Ok(new { markedAsRead = updatedCount });
    }

    private async Task<CurrentUserContext> RequireActiveUserAsync(CancellationToken ct)
    {
        var user = await _currentUser.GetCurrentUserAsync(ct)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }
        return user;
    }
}
