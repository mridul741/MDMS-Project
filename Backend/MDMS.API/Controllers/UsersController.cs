using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize(Policy = "EnterpriseOnly")]
[ApiController]
[Route("api/[controller]")]
public sealed class UsersController : ControllerBase
{
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly ICrudWriteService _crudWriteService;
    private readonly ICurrentUserService _currentUser;

    public UsersController(
        IEnterpriseAdminReadService enterpriseAdminReadService,
        ICrudWriteService crudWriteService,
        ICurrentUserService currentUser)
    {
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _crudWriteService = crudWriteService;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] int? year = null,
        [FromQuery] string? search = null,
        [FromQuery] string? role = null,
        [FromQuery] string? status = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _enterpriseAdminReadService.GetUsersAsync(
            year, search, role, status, sortBy, sortDir, cancellationToken);
        return Ok(result);
    }

    [AuditOnFailure(AuditActions.Update, "User")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateUser(
        int id,
        [FromBody] UpdateUserRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateUserAsync(id, request, actor, cancellationToken);
        return Ok(updated);
    }

    [AuditOnFailure(AuditOnFailureAttribute.StatusChange, "User")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateUserStatus(
        int id,
        [FromBody] UpdateStatusRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var result = await _crudWriteService.UpdateUserStatusAsync(id, request, actor, cancellationToken);
        return Ok(result);
    }

    private async Task<CurrentUserContext> RequireActiveActorAsync(CancellationToken ct)
    {
        var user = await _currentUser.GetCurrentUserAsync(ct)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }
        return user;
    }
}
