using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.DTOs.Operations;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize(Policy = "ZoneAdminOrEnterprise")]
[ApiController]
[Route("api/[controller]")]
public sealed class CustomersController : ControllerBase
{
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly ICrudWriteService _crudWriteService;
    private readonly IOperationsService _operationsService;
    private readonly ICurrentUserService _currentUser;

    public CustomersController(
        IZoneAdminReadService zoneAdminReadService,
        ICrudWriteService crudWriteService,
        IOperationsService operationsService,
        ICurrentUserService currentUser)
    {
        _zoneAdminReadService = zoneAdminReadService;
        _crudWriteService = crudWriteService;
        _operationsService = operationsService;
        _currentUser = currentUser;
    }

    [HttpGet]
    public async Task<IActionResult> GetCustomers(
        [FromQuery] int? zoneId = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? status = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var effectiveZoneId = zoneId;
        if (user.Role == "ZoneAdmin")
        {
            if (zoneId.HasValue && zoneId.Value != user.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin cannot access customers in another zone.");
            }
            effectiveZoneId = user.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }

        var result = await _zoneAdminReadService.GetCustomersAsync(
            effectiveZoneId, search, page, pageSize, status, sortBy, sortDir, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetCustomerById(int id, CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var result = await _zoneAdminReadService.GetCustomerByIdAsync(id, cancellationToken);
        if (result is null)
        {
            return NotFound(new { status = 404, title = "Not Found", detail = $"Customer {id} was not found." });
        }

        if (user.Role == "ZoneAdmin" && result.ZoneId != user.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin cannot access a customer in another zone.");
        }

        return Ok(result);
    }

    [AuditOnFailure(AuditActions.Create, "Customer")]
    [HttpPost]
    public async Task<IActionResult> CreateCustomer(
        [FromBody] CreateCustomerRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var created = await _crudWriteService.CreateCustomerAsync(request, actor, cancellationToken);
        return CreatedAtAction(nameof(GetCustomerById), new { id = created.Id }, created);
    }

    [AuditOnFailure(AuditActions.Update, "Customer")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateCustomer(
        int id,
        [FromBody] UpdateCustomerRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateCustomerAsync(id, request, actor, cancellationToken);
        return Ok(updated);
    }

    [AuditOnFailure(AuditOnFailureAttribute.StatusChange, "Customer")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateCustomerStatus(
        int id,
        [FromBody] UpdateStatusRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var result = await _crudWriteService.UpdateCustomerStatusAsync(id, request, actor, cancellationToken);
        return Ok(result);
    }

    [AuditOnFailure(AuditActions.Deactivate, "Customers")]
    [HttpPost("bulk-deactivate")]
    public async Task<IActionResult> BulkDeactivateCustomers(
        [FromBody] BulkDeactivateRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var result = await _operationsService.BulkDeactivateCustomersAsync(request, actor, cancellationToken);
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
}
