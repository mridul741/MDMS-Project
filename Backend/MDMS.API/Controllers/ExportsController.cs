using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize(Policy = "ZoneAdminOrEnterprise")]
[ApiController]
[Route("api/[controller]")]
public sealed class ExportsController : ControllerBase
{
    private readonly IOperationsService _operations;
    private readonly ICurrentUserService _currentUser;

    public ExportsController(IOperationsService operations, ICurrentUserService currentUser)
    {
        _operations = operations;
        _currentUser = currentUser;
    }

    [HttpGet("meters")]
    public async Task<IActionResult> ExportMeters(
        [FromQuery] int? zoneId = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        CancellationToken ct = default)
    {
        var actor = await RequireActiveActorAsync(ct);
        var file = await _operations.ExportMetersCsvAsync(zoneId, search, status, actor, ct);
        return File(file.Content, file.ContentType, file.FileName);
    }

    [HttpGet("customers")]
    public async Task<IActionResult> ExportCustomers(
        [FromQuery] int? zoneId = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        CancellationToken ct = default)
    {
        var actor = await RequireActiveActorAsync(ct);
        var file = await _operations.ExportCustomersCsvAsync(zoneId, search, status, actor, ct);
        return File(file.Content, file.ContentType, file.FileName);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("audit-logs")]
    public async Task<IActionResult> ExportAuditLogs(
        [FromQuery] string? user = null,
        [FromQuery] string? status = null,
        [FromQuery] DateTime? fromDate = null,
        [FromQuery] DateTime? toDate = null,
        CancellationToken ct = default)
    {
        var actor = await RequireActiveActorAsync(ct);
        var file = await _operations.ExportAuditLogsCsvAsync(user, status, fromDate, toDate, actor, ct);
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
