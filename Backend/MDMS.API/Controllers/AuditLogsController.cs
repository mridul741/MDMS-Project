using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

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
        CancellationToken cancellationToken = default)
    {
        var result = await _enterpriseAdminReadService.GetAuditLogsAsync(
            user, status, fromDate, toDate, page, pageSize, cancellationToken);
        return Ok(result);
    }
}
