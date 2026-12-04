using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class DashboardController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly ICurrentUserService _currentUser;

    public DashboardController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        IEnterpriseAdminReadService enterpriseAdminReadService,
        ICurrentUserService currentUser)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _currentUser = currentUser;
    }

    [Authorize(Policy = "EndUserOnly")]
    [HttpGet("end-user")]
    public async Task<IActionResult> GetEndUserDashboard(CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var result = await _endUserReadService.GetDashboardAsync(user.DomainUserId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "End-user dashboard data was not found." })
            : Ok(result);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("zone")]
    public async Task<IActionResult> GetZoneDashboard(
        [FromQuery] int? zoneId,
        CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var effectiveZoneId = ResolveScopedZoneId(user, zoneId);
        var result = await _zoneAdminReadService.GetDashboardAsync(effectiveZoneId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Zone dashboard data was not found." })
            : Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("enterprise")]
    public async Task<IActionResult> GetEnterpriseDashboard(CancellationToken cancellationToken)
    {
        await RequireActiveUserAsync(cancellationToken);
        var result = await _enterpriseAdminReadService.GetDashboardAsync(cancellationToken);
        return Ok(result);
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

    private static int? ResolveScopedZoneId(CurrentUserContext user, int? requestedZoneId)
    {
        if (user.Role == "ZoneAdmin")
        {
            if (requestedZoneId.HasValue && requestedZoneId.Value != user.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin cannot access another zone.");
            }
            return user.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }
        return requestedZoneId;
    }
}
