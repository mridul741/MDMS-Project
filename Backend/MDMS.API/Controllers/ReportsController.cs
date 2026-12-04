using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class ReportsController : ControllerBase
{
    private readonly IOperationsService _operations;
    private readonly ICurrentUserService _currentUser;

    public ReportsController(IOperationsService operations, ICurrentUserService currentUser)
    {
        _operations = operations;
        _currentUser = currentUser;
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("consumption")]
    public async Task<IActionResult> GetConsumptionReport(
        [FromQuery] int? zoneId = null,
        [FromQuery] int? meterId = null,
        [FromQuery] string range = "Month",
        [FromQuery] DateTime? startDate = null,
        [FromQuery] DateTime? endDate = null,
        CancellationToken ct = default)
    {
        var actor = await RequireActiveActorAsync(ct);
        var result = await _operations.GetConsumptionReportAsync(zoneId, meterId, range, startDate, endDate, actor, ct);
        return Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("audit-logs")]
    public async Task<IActionResult> ExportAuditLogsReport(
        [FromQuery] string format = "pdf",
        [FromQuery] string? user = null,
        [FromQuery] string? status = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        CancellationToken ct = default)
    {
        var actor = await RequireActiveActorAsync(ct);
        var file = format.Trim().Equals("csv", StringComparison.OrdinalIgnoreCase)
            ? await _operations.ExportAuditLogsCsvAsync(user, status, fromDate, toDate, actor, ct)
            : await _operations.GenerateAuditLogsPdfAsync(user, status, fromDate, toDate, actor, ct);

        return File(file.Content, file.ContentType, file.FileName);
    }

    private async Task<CurrentUserContext> RequireActiveActorAsync(CancellationToken ct)
    {
        var user = await _currentUser.GetCurrentUserAsync(ct)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
            throw new UnauthorizedAccessException("This account is deactivated.");
        return user;
    }
}
