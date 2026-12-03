using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class MetersController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly MdmsDbContext _db;

    public MetersController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _db = db;
    }

    public sealed record CreateMeterRequest(
        string MeterNumber,
        int OwnerId,
        string Address,
        string TariffCategory);

    public sealed record UpdateMeterRequest(
        int OwnerId,
        string Address,
        string TariffCategory);

    public sealed record UpdateMeterStatusRequest(string Status);
    public sealed record BulkMeterStatusRequest(List<int> MeterIds, string Status);
    public sealed record ImportMeterRow(string MeterNumber, string OwnerEmail, string Address, string TariffCategory);
    public sealed record ImportMetersRequest(List<ImportMeterRow> Rows);

    [HttpGet]
    public async Task<IActionResult> GetMeters(
        [FromQuery] string? scope = null,
        [FromQuery] string? zoneId = null,
        [FromQuery] string? endUserId = null,
        [FromQuery] string? search = null,
        [FromQuery] string? status = null,
        [FromQuery] int? page = null,
        [FromQuery] int pageSize = 10,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var ws))
        {
            status = ws;
        }
        if (string.IsNullOrWhiteSpace(zoneId) && whereFilters.TryGetValue("zoneId", out var wz))
        {
            zoneId = wz;
        }

        var resolvedZoneId = FrontendCompatController.ParseZoneId(zoneId);
        // Enforce ZoneAdmin scoping from JWT session
        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            resolvedZoneId = sessionZoneId;
            scope = "zone";
        }

        if (page.HasValue && !jsonPage.HasValue)
        {
            var result = await _zoneAdminReadService.GetMetersAsync(
                scope, resolvedZoneId, search, status, page.Value, pageSize, cancellationToken);
            return Ok(result);
        }

        var query = _db.Meters.AsNoTracking().AsQueryable();
        if (resolvedZoneId.HasValue)
        {
            query = query.Where(m => m.ZoneId == resolvedZoneId.Value);
        }
        if (int.TryParse(endUserId, out var ownerId))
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
                m.OwnerId.ToString().Contains(term));
        }

        var meters = await query
            .OrderBy(m => m.Id)
            .Select(m => new
            {
                id = m.Id.ToString(),
                meterNumber = m.MeterNumber,
                endUserId = m.OwnerId.ToString(),
                zoneId = m.ZoneId.ToString(),
                type = m.TariffCategory,
                status = m.Status == EntityStatus.Active ? "Active" : "Inactive"
            })
            .ToListAsync(cancellationToken);

        return jsonPage.HasValue
            ? Ok(FrontendCompatController.ToJsonPage(meters, jsonPage.Value, jsonPerPage))
            : Ok(meters);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetMeterById(int id, CancellationToken cancellationToken)
    {
        var result = await _zoneAdminReadService.GetMeterByIdAsync(id, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Meter {id} was not found." })
            : Ok(result);
    }

    [HttpGet("{id:int}/readings")]
    public async Task<IActionResult> GetMeterReadings(
        int id,
        [FromQuery] string range = "Week",
        [FromQuery] DateTime? startDate = null,
        [FromQuery] DateTime? endDate = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _endUserReadService.GetMeterReadingsAsync(id, range, startDate, endDate, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Meter {id} was not found." })
            : Ok(result);
    }

    [Authorize(Roles = "zone")]
    [HttpPost]
    public async Task<IActionResult> CreateMeter([FromBody] CreateMeterRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var zoneId))
        {
            return Forbid();
        }

        var meterNumber = request.MeterNumber.Trim();
        if (await _db.Meters.AnyAsync(m => m.MeterNumber.ToLower() == meterNumber.ToLower(), cancellationToken))
        {
            return Conflict(new { message = $"Meter number '{meterNumber}' already exists." });
        }

        var owner = await _db.Users.FirstOrDefaultAsync(
            u => u.Id == request.OwnerId && u.Role == UserRole.Customer,
            cancellationToken);

        if (owner is null || owner.ZoneId != zoneId)
        {
            return BadRequest(new { message = "Meter owner must be a customer in your assigned zone." });
        }

        var meter = new Meter
        {
            MeterNumber = meterNumber,
            OwnerId = owner.Id,
            ZoneId = zoneId,
            Address = request.Address.Trim(),
            TariffCategory = string.IsNullOrWhiteSpace(request.TariffCategory) ? "Residential-A" : request.TariffCategory.Trim(),
            Status = EntityStatus.Active,
            LastReading = 0m,
            InstalledDate = DateTime.UtcNow
        };
        _db.Meters.Add(meter);
        AddAuditLog("Create Meter", $"Meter:{meter.MeterNumber}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetMeterById), new { id = meter.Id }, new
        {
            id = meter.Id,
            meterNumber = meter.MeterNumber,
            ownerId = meter.OwnerId,
            zoneId = meter.ZoneId,
            status = "Active"
        });
    }

    [Authorize(Roles = "zone")]
    [HttpPost("import")]
    public async Task<IActionResult> ImportMeters([FromBody] ImportMetersRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var zoneId))
        {
            return Forbid();
        }

        var errors = new List<object>();
        var imported = new List<Meter>();
        var existingNumbers = (await _db.Meters.Select(m => m.MeterNumber.ToLower()).ToListAsync(cancellationToken)).ToHashSet();
        var zoneCustomers = await _db.Users
            .Where(u => u.ZoneId == zoneId && u.Role == UserRole.Customer)
            .ToDictionaryAsync(u => u.Email.ToLower(), u => u, cancellationToken);

        for (int i = 0; i < request.Rows.Count; i++)
        {
            var row = request.Rows[i];
            var rowNum = i + 1;
            var meterNo = row.MeterNumber?.Trim() ?? string.Empty;
            var ownerEmail = row.OwnerEmail?.Trim().ToLowerInvariant() ?? string.Empty;

            if (string.IsNullOrWhiteSpace(meterNo))
            {
                errors.Add(new { row = rowNum, message = "MeterNumber is required." });
                continue;
            }
            if (!existingNumbers.Add(meterNo.ToLower()))
            {
                errors.Add(new { row = rowNum, message = $"Duplicate meter number '{meterNo}'." });
                continue;
            }
            if (!zoneCustomers.TryGetValue(ownerEmail, out var owner))
            {
                errors.Add(new { row = rowNum, message = $"Customer '{row.OwnerEmail}' not found in this zone." });
                continue;
            }

            imported.Add(new Meter
            {
                MeterNumber = meterNo,
                OwnerId = owner.Id,
                ZoneId = zoneId,
                Address = string.IsNullOrWhiteSpace(row.Address) ? owner.Address : row.Address.Trim(),
                TariffCategory = string.IsNullOrWhiteSpace(row.TariffCategory) ? "Residential-A" : row.TariffCategory.Trim(),
                Status = EntityStatus.Active,
                LastReading = 0m,
                InstalledDate = DateTime.UtcNow
            });
        }

        if (imported.Count > 0)
        {
            _db.Meters.AddRange(imported);
            AddAuditLog("Import Meters CSV", $"{imported.Count} meters", AuditStatus.Success);
            await _db.SaveChangesAsync(cancellationToken);
        }

        return Ok(new { importedCount = imported.Count, errors });
    }

    [Authorize(Roles = "zone,enterprise")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateMeter(int id, [FromBody] UpdateMeterRequest request, CancellationToken cancellationToken)
    {
        var meter = await _db.Meters.FirstOrDefaultAsync(m => m.Id == id, cancellationToken);
        if (meter is null)
        {
            return NotFound(new { message = $"Meter {id} was not found." });
        }

        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId) && meter.ZoneId != sessionZoneId)
        {
            return Forbid();
        }

        var owner = await _db.Users.FirstOrDefaultAsync(u => u.Id == request.OwnerId && u.Role == UserRole.Customer, cancellationToken);
        if (owner is null || owner.ZoneId != meter.ZoneId)
        {
            return BadRequest(new { message = "Meter owner must belong to the same zone as the meter." });
        }

        meter.OwnerId = owner.Id;
        meter.Address = request.Address.Trim();
        meter.TariffCategory = request.TariffCategory.Trim();

        AddAuditLog("Edit Meter", $"Meter:{meter.MeterNumber}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { message = "Meter updated successfully." });
    }

    [Authorize(Roles = "zone,enterprise")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateMeterStatus(int id, [FromBody] UpdateMeterStatusRequest request, CancellationToken cancellationToken)
    {
        var meter = await _db.Meters.FirstOrDefaultAsync(m => m.Id == id, cancellationToken);
        if (meter is null)
        {
            return NotFound(new { message = $"Meter {id} was not found." });
        }

        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId) && meter.ZoneId != sessionZoneId)
        {
            return Forbid();
        }

        var nextStatus = request.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)
            ? EntityStatus.Active
            : EntityStatus.Deactivated;
        meter.Status = nextStatus;

        AddAuditLog(
            nextStatus == EntityStatus.Active ? "Activate Meter" : "Deactivate Meter",
            $"Meter:{meter.MeterNumber}",
            AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { id = meter.Id, status = nextStatus == EntityStatus.Active ? "Active" : "Inactive" });
    }

    [Authorize(Roles = "zone")]
    [HttpPatch("bulk-status")]
    public async Task<IActionResult> BulkUpdateStatus([FromBody] BulkMeterStatusRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            return Forbid();
        }

        var nextStatus = request.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)
            ? EntityStatus.Active
            : EntityStatus.Deactivated;

        var meters = await _db.Meters
            .Where(m => request.MeterIds.Contains(m.Id) && m.ZoneId == sessionZoneId)
            .ToListAsync(cancellationToken);

        foreach (var meter in meters)
        {
            meter.Status = nextStatus;
        }

        AddAuditLog("Bulk Update Meter Status", $"{meters.Count} meters -> {request.Status}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { updatedCount = meters.Count });
    }

    private void AddAuditLog(string action, string resource, AuditStatus status)
    {
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId);
        var actorName = User.FindFirstValue(ClaimTypes.Name) ?? "Admin";
        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"AUD-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            Timestamp = DateTime.UtcNow,
            UserId = actorId > 0 ? actorId : null,
            UserName = actorName,
            Action = action,
            Resource = resource,
            Status = status
        });
    }
}
