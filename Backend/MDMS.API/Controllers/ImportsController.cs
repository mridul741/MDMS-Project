using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize(Policy = "ZoneAdminOrEnterprise")]
[ApiController]
[Route("api/[controller]")]
public sealed class ImportsController : ControllerBase
{
    private readonly IOperationsService _operations;
    private readonly ICurrentUserService _currentUser;

    public ImportsController(IOperationsService operations, ICurrentUserService currentUser)
    {
        _operations = operations;
        _currentUser = currentUser;
    }

    [HttpPost("customers/preview")]
    public async Task<IActionResult> PreviewCustomers(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            throw new ArgumentException("CSV file is required.");

        var actor = await RequireActiveActorAsync(ct);
        await using var stream = file.OpenReadStream();
        var result = await _operations.PreviewCustomerImportAsync(stream, file.FileName, actor, ct);
        return Ok(result);
    }

    [AuditOnFailure(AuditActions.Import, "Customers")]
    [HttpPost("customers/commit")]
    public async Task<IActionResult> CommitCustomers([FromQuery] int importJobId, CancellationToken ct)
    {
        var actor = await RequireActiveActorAsync(ct);
        var result = await _operations.CommitCustomerImportAsync(importJobId, actor, ct);
        return Ok(result);
    }

    [HttpPost("meters/preview")]
    public async Task<IActionResult> PreviewMeters(IFormFile file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            throw new ArgumentException("CSV file is required.");

        var actor = await RequireActiveActorAsync(ct);
        await using var stream = file.OpenReadStream();
        var result = await _operations.PreviewMeterImportAsync(stream, file.FileName, actor, ct);
        return Ok(result);
    }

    [AuditOnFailure(AuditActions.Import, "Meters")]
    [HttpPost("meters/commit")]
    public async Task<IActionResult> CommitMeters([FromQuery] int importJobId, CancellationToken ct)
    {
        var actor = await RequireActiveActorAsync(ct);
        var result = await _operations.CommitMeterImportAsync(importJobId, actor, ct);
        return Ok(result);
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
