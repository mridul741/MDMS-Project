using MDMS.API.Services;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

/// <summary>Freshness of meter readings for "last synced" indicators on live dashboards.</summary>
[ApiController]
[Authorize]
[Route("api/readings/status")]
public sealed class ReadingStatusController : ControllerBase
{
    private readonly IReadingQueryService _readingQueryService;
    private readonly ICurrentUserService _currentUser;

    public ReadingStatusController(IReadingQueryService readingQueryService, ICurrentUserService currentUser)
    {
        _readingQueryService = readingQueryService;
        _currentUser = currentUser;
    }

    /// <summary>
    /// Latest reading time and reporting-meter count, scoped to the caller
    /// (own meters / own zone / everything, optionally narrowed by zoneId, customerId, meterId).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetStatus(
        [FromQuery] string? zoneId = null,
        [FromQuery] string? customerId = null,
        [FromQuery] string? meterId = null,
        CancellationToken cancellationToken = default)
    {
        var user = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var scope = ReadingScopeResolver.Resolve(
            user,
            ReadingScopeResolver.ParseId(zoneId),
            ReadingScopeResolver.ParseId(customerId),
            ReadingScopeResolver.ParseId(meterId));

        return Ok(await _readingQueryService.GetStatusAsync(scope, cancellationToken));
    }
}
