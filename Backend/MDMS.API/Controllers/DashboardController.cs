using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class DashboardController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;

    public DashboardController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        IEnterpriseAdminReadService enterpriseAdminReadService)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _enterpriseAdminReadService = enterpriseAdminReadService;
    }

    [HttpGet("end-user")]
    public async Task<IActionResult> GetEndUserDashboard(
        [FromQuery] int? customerId,
        CancellationToken cancellationToken)
    {
        var result = await _endUserReadService.GetDashboardAsync(customerId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "End-user dashboard data was not found." })
            : Ok(result);
    }

    [HttpGet("zone")]
    public async Task<IActionResult> GetZoneDashboard(
        [FromQuery] int? zoneId,
        CancellationToken cancellationToken)
    {
        var result = await _zoneAdminReadService.GetDashboardAsync(zoneId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Zone dashboard data was not found." })
            : Ok(result);
    }

    [HttpGet("enterprise")]
    public async Task<IActionResult> GetEnterpriseDashboard(CancellationToken cancellationToken)
    {
        var result = await _enterpriseAdminReadService.GetDashboardAsync(cancellationToken);
        return Ok(result);
    }
}
