using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class ZonesController : ControllerBase
{
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly ICrudWriteService _crudWriteService;
    private readonly IOperationsService _operationsService;
    private readonly ICurrentUserService _currentUser;
    private readonly MdmsDbContext _db;

    public ZonesController(
        IEnterpriseAdminReadService enterpriseAdminReadService,
        ICrudWriteService crudWriteService,
        IOperationsService operationsService,
        ICurrentUserService currentUser,
        MdmsDbContext db)
    {
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _crudWriteService = crudWriteService;
        _operationsService = operationsService;
        _currentUser = currentUser;
        _db = db;
    }

    [Authorize]
    [HttpGet]
    public async Task<IActionResult> GetZones(
        [FromQuery] string? id = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var ws))
        {
            status = ws;
        }

        if (actor.Role == "EnterpriseAdmin" && !jsonPage.HasValue && string.IsNullOrWhiteSpace(id) && string.IsNullOrWhiteSpace(where))
        {
            // Support both typed DTOs and frontend array shape
        }

        var query = _db.Zones.AsNoTracking().Include(z => z.AssignedAdmin).AsQueryable();
        if (actor.Role != "EnterpriseAdmin" && actor.ZoneId.HasValue)
        {
            query = query.Where(z => z.Id == actor.ZoneId.Value);
        }

        var parsedId = FrontendCompatController.ParseZoneId(id);
        if (parsedId.HasValue)
        {
            query = query.Where(z => z.Id == parsedId.Value);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(z =>
                z.Name.ToLower().Contains(term) ||
                z.Code.ToLower().Contains(term) ||
                z.Location.ToLower().Contains(term));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase) &&
            Enum.TryParse<EntityStatus>(status, true, out var parsedStatus))
        {
            query = query.Where(z => z.Status == parsedStatus);
        }

        var zones = await query
            .OrderBy(z => z.Id)
            .Select(z => new
            {
                id = z.Id.ToString(),
                code = z.Code,
                name = z.Name,
                location = z.Location,
                pincode = z.Pincode,
                description = z.Description,
                latitude = z.Latitude,
                longitude = z.Longitude,
                admin = z.AssignedAdmin != null ? z.AssignedAdmin.Name : "Unassigned",
                adminName = z.AssignedAdmin != null ? z.AssignedAdmin.Name : "Unassigned",
                status = z.Status == EntityStatus.Active ? "Active" : "Inactive",
                meterCount = z.Meters.Count(m => m.Status == EntityStatus.Active)
            })
            .ToListAsync(cancellationToken);

        return jsonPage.HasValue
            ? Ok(FrontendCompatController.ToJsonPage(zones, jsonPage.Value, jsonPerPage))
            : Ok(zones);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("map")]
    public async Task<IActionResult> GetZoneMap(CancellationToken cancellationToken = default)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var markers = await _operationsService.GetZoneMapMarkersAsync(actor, cancellationToken);
        return Ok(markers);
    }

    [Authorize]
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetZoneById(int id, CancellationToken cancellationToken)
    {
        var result = await _enterpriseAdminReadService.GetZoneByIdAsync(id, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Zone {id} was not found." })
            : Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [AuditOnFailure(AuditActions.Create, "Zone")]
    [HttpPost]
    public async Task<IActionResult> CreateZone(
        [FromBody] CreateZoneRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var created = await _crudWriteService.CreateZoneAsync(request, actor, cancellationToken);
        return CreatedAtAction(nameof(GetZoneById), new { id = created.Id }, created);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [AuditOnFailure(AuditActions.Update, "Zone")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateZone(
        int id,
        [FromBody] UpdateZoneRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateZoneAsync(id, request, actor, cancellationToken);
        return Ok(updated);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [AuditOnFailure(AuditOnFailureAttribute.StatusChange, "Zone")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateZoneStatus(
        int id,
        [FromBody] UpdateStatusRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveActorAsync(cancellationToken);
        var result = await _crudWriteService.UpdateZoneStatusAsync(id, request, actor, cancellationToken);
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
