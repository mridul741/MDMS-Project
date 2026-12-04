using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize(Policy = "EnterpriseOnly")]
[ApiController]
[Route("api/audit-logs")]
public sealed class AuditLogsController : ControllerBase
{
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;

    public AuditLogsController(IEnterpriseAdminReadService enterpriseAdminReadService)
    {
        _enterpriseAdminReadService = enterpriseAdminReadService;
    }

    [HttpGet]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery] string? user = null,
        [FromQuery] string? status = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _enterpriseAdminReadService.GetAuditLogsAsync(
            user, status, fromDate, toDate, page, pageSize, sortBy, sortDir, cancellationToken);
        return Ok(result);
    }
}
