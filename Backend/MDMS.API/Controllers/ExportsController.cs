using MDMS.Domain.Services;
using MDMS.API.Services;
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
    private readonly IAuditLogger _audit;

    public ExportsController(IOperationsService operations, ICurrentUserService currentUser, IAuditLogger audit)
    {
        _operations = operations;
        _currentUser = currentUser;
        _audit = audit;
    }

    [AuditOnFailure(AuditActions.Export, "Meters")]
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

    [AuditOnFailure(AuditActions.Export, "Customers")]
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
    [AuditOnFailure(AuditActions.Export, "AuditLogs")]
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
        await _audit.LogAsync(new AuditEntry(
            AuditActions.Export, "AuditLogs", null, $"Exported audit logs to CSV ({file.FileName})",
            ActorId: actor.DomainUserId, ActorRole: actor.Role,
            Metadata: new Dictionary<string, object?>
            {
                ["format"] = "csv", ["user"] = user, ["status"] = status, ["fromDate"] = fromDate, ["toDate"] = toDate
            }), ct);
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
