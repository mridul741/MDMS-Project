using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.DTOs.Operations;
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
public sealed class MetersController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly ICrudWriteService _crudWriteService;
    private readonly IOperationsService _operationsService;
    private readonly ICurrentUserService _currentUser;
    private readonly MdmsDbContext _db;

    public MetersController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        ICrudWriteService crudWriteService,
        IOperationsService operationsService,
        ICurrentUserService currentUser,
        MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _crudWriteService = crudWriteService;
        _operationsService = operationsService;
        _currentUser = currentUser;
        _db = db;
    }

    [Authorize]
    [HttpGet]
    public async Task<IActionResult> GetMeters(
        [FromQuery] string? scope = null,
        [FromQuery] string? zoneId = null,
        [FromQuery] string? endUserId = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] int? page = null,
        [FromQuery] int pageSize = 10,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_sort")] string? jsonSort = null,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var ws)) status = ws;
        if (string.IsNullOrWhiteSpace(zoneId) && whereFilters.TryGetValue("zoneId", out var wz)) zoneId = wz;

        var resolvedZoneId = FrontendCompatController.ParseZoneId(zoneId);
        if (user.Role == "ZoneAdmin")
        {
            resolvedZoneId = user.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
            scope = "zone";
        }

        if (page.HasValue && !jsonPage.HasValue && user.Role != "Customer")
        {
            var result = await _zoneAdminReadService.GetMetersAsync(
                scope, resolvedZoneId, search, status, page.Value, pageSize, sortBy, sortDir, cancellationToken);
            return Ok(result);
        }

        var query = _db.Meters.AsNoTracking().AsQueryable();
        if (user.Role == "Customer")
        {
            query = query.Where(m => m.OwnerId == user.DomainUserId);
        }
        else if (resolvedZoneId.HasValue)
        {
            query = query.Where(m => m.ZoneId == resolvedZoneId.Value);
        }

        if (int.TryParse(endUserId, out var ownerId) && user.Role != "Customer")
        {
            query = query.Where(m => m.OwnerId == ownerId);
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            var target = status.Equals("Active", StringComparison.OrdinalIgnoreCase)
                ? EntityStatus.Active
                : EntityStatus.Deactivated;
            query = query.Where(m => m.Status == target);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(m =>
                m.MeterNumber.ToLower().Contains(term) ||
                m.Id.ToString().Contains(term) ||
                m.OwnerId.ToString().Contains(term) ||
                m.Owner.Name.ToLower().Contains(term) ||
                m.Owner.Email.ToLower().Contains(term));
        }

        var sortDescending = jsonSort?.StartsWith("-", StringComparison.Ordinal) == true;
        var sortField = jsonSort?.TrimStart('-').ToLowerInvariant();
        query = (sortField, sortDescending) switch
        {
            ("meternumber", false) => query.OrderBy(m => m.MeterNumber),
            ("meternumber", true) => query.OrderByDescending(m => m.MeterNumber),
            ("enduserid", false) or ("ownerid", false) => query.OrderBy(m => m.OwnerId),
            ("enduserid", true) or ("ownerid", true) => query.OrderByDescending(m => m.OwnerId),
            ("zoneid", false) => query.OrderBy(m => m.ZoneId),
            ("zoneid", true) => query.OrderByDescending(m => m.ZoneId),
            ("status", false) => query.OrderBy(m => m.Status),
            ("status", true) => query.OrderByDescending(m => m.Status),
            ("type", false) or ("tariffcategory", false) => query.OrderBy(m => m.TariffCategory),
            ("type", true) or ("tariffcategory", true) => query.OrderByDescending(m => m.TariffCategory),
            ("lastreading", false) => query.OrderBy(m => m.LastReading),
            ("lastreading", true) => query.OrderByDescending(m => m.LastReading),
            ("id", true) => query.OrderByDescending(m => m.Id),
            _ => query.OrderBy(m => m.Id)
        };

        var meters = await query
            .Select(m => new
            {
                id = m.Id.ToString(),
                meterNumber = m.MeterNumber,
                endUserId = m.OwnerId.ToString(),
                ownerName = m.Owner.Name,
                zoneId = m.ZoneId.ToString(),
                type = m.TariffCategory,
                status = m.Status == EntityStatus.Active ? "Active" : "Inactive",
                address = m.Address,
                installedDate = m.InstalledDate,
                lastReading = m.LastReading,
                lastReadingAt = _db.MeterReadings
                    .Where(reading => reading.MeterId == m.Id)
                    .Max(reading => (DateTime?)reading.ReadingTimestamp)
            })
            .ToListAsync(cancellationToken);

        return jsonPage.HasValue
            ? Ok(FrontendCompatController.ToJsonPage(meters, jsonPage.Value, jsonPerPage))
            : Ok(meters);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetMeterById(int id, CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var result = await _zoneAdminReadService.GetMeterByIdAsync(id, cancellationToken);
        if (result is null)
        {
            return NotFound(new { status = 404, title = "Not Found", detail = $"Meter {id} was not found." });
        }

        if (user.Role == "ZoneAdmin" && result.ZoneId != user.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin cannot access a meter in another zone.");
        }

        return Ok(result);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [AuditOnFailure(AuditActions.Create, "Meter")]
    [HttpPost]
    public async Task<IActionResult> CreateMeter(
        [FromBody] CreateMeterRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var created = await _crudWriteService.CreateMeterAsync(request, actor, cancellationToken);
        return CreatedAtAction(nameof(GetMeterById), new { id = created.Id }, created);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [AuditOnFailure(AuditActions.Update, "Meter")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateMeter(
        int id,
        [FromBody] UpdateMeterRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateMeterAsync(id, request, actor, cancellationToken);
        return Ok(updated);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [AuditOnFailure(AuditOnFailureAttribute.StatusChange, "Meter")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateMeterStatus(
        int id,
        [FromBody] UpdateStatusRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var result = await _crudWriteService.UpdateMeterStatusAsync(id, request, actor, cancellationToken);
        return Ok(result);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [AuditOnFailure(AuditActions.Deactivate, "Meters")]
    [HttpPost("bulk-deactivate")]
    public async Task<IActionResult> BulkDeactivateMeters(
        [FromBody] BulkDeactivateRequestDto request,
        CancellationToken cancellationToken)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var result = await _operationsService.BulkDeactivateMetersAsync(request, actor, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:int}/readings")]
    public async Task<IActionResult> GetMeterReadings(
        int id,
        [FromQuery] string range = "Week",
        [FromQuery] DateTime? startDate = null,
        [FromQuery] DateTime? endDate = null,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var meter = await _zoneAdminReadService.GetMeterByIdAsync(id, cancellationToken);
        if (meter is null)
        {
            return NotFound(new { status = 404, title = "Not Found", detail = $"Meter {id} was not found." });
        }

        if (user.Role == "Customer" && meter.OwnerId != user.DomainUserId)
        {
            throw new UnauthorizedAccessException("You cannot access another customer's meter readings.");
        }

        if (user.Role == "ZoneAdmin" && meter.ZoneId != user.ZoneId)
        {
            throw new UnauthorizedAccessException("Zone Admin cannot access meter readings in another zone.");
        }

        var result = await _endUserReadService.GetMeterReadingsAsync(id, range, startDate, endDate, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Meter {id} was not found." })
            : Ok(result);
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
