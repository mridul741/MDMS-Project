using MDMS.API.Services;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

/// <summary>
/// Alert roll-up counts for dashboards and the zone map, scoped to the caller:
/// customers see their own meters, zone admins their zone, enterprise admins everything
/// (optionally one zone via ?zoneId=).
/// </summary>
[ApiController]
[Authorize]
[Route("api/alerts/summary")]
public sealed class AlertSummaryController : ControllerBase
{
    private readonly IAlertWorkflowService _alertWorkflow;
    private readonly ICurrentUserService _currentUser;

    public AlertSummaryController(IAlertWorkflowService alertWorkflow, ICurrentUserService currentUser)
    {
        _alertWorkflow = alertWorkflow;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetSummary(
        [FromQuery] string? zoneId = null,
        CancellationToken cancellationToken = default)
    {
        var user = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var scope = ReadingScopeResolver.Resolve(user, ReadingScopeResolver.ParseId(zoneId), null, null);
        return Ok(await _alertWorkflow.GetSummaryAsync(scope.ZoneId, scope.OwnerId, cancellationToken));
    }
}
