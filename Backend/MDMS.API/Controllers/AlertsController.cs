using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[Authorize(Policy = "ZoneAdminOrEnterprise")]
[ApiController]
[Route("api/[controller]")]
public sealed class AlertsController : ControllerBase
{
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly ICurrentUserService _currentUser;
    private readonly MdmsDbContext _db;

    public AlertsController(IZoneAdminReadService zoneAdminReadService, ICurrentUserService currentUser, MdmsDbContext db)
    {
        _zoneAdminReadService = zoneAdminReadService;
        _currentUser = currentUser;
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> GetAlerts(
        [FromQuery] string? scope = null,
        [FromQuery] string? zoneId = null,
        [FromQuery] string? severity = null,
        [FromQuery] string? status = null,
        [FromQuery] int? page = null,
        [FromQuery] int pageSize = 20,
        [FromQuery] string? search = null,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortDir = null,
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_sort")] string? jsonSort = null,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var user = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!user.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(severity) && whereFilters.TryGetValue("severity", out var wsev)) severity = wsev;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var wst)) status = wst;

        var effectiveZoneId = FrontendCompatController.ParseZoneId(zoneId);
        if (user.Role == "ZoneAdmin")
        {
            effectiveZoneId = user.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
            scope = "zone";
        }

        if (page.HasValue && !jsonPage.HasValue)
        {
            var result = await _zoneAdminReadService.GetAlertsAsync(
                scope, effectiveZoneId, severity, status, page.Value, pageSize, search, sortBy, sortDir, cancellationToken);
            return Ok(result);
        }

        var query = _db.Alerts.AsNoTracking().AsQueryable();
        if (effectiveZoneId.HasValue)
        {
            query = query.Where(a => a.ZoneId == effectiveZoneId.Value);
        }
        if (!string.IsNullOrWhiteSpace(severity) && !severity.Equals("All", StringComparison.OrdinalIgnoreCase) &&
            Enum.TryParse<AlertSeverity>(severity, true, out var parsedSev))
        {
            query = query.Where(a => a.Severity == parsedSev);
        }
        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase) &&
            Enum.TryParse<AlertStatus>(status, true, out var parsedSt))
        {
            query = query.Where(a => a.Status == parsedSt);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(a =>
                a.Title.ToLower().Contains(term) ||
                a.Message.ToLower().Contains(term) ||
                a.Id.ToString().Contains(term) ||
                (a.Meter != null &&
                    (a.Meter.MeterNumber.ToLower().Contains(term) ||
                     a.Meter.Owner.Name.ToLower().Contains(term))));
        }

        var sortDescending = jsonSort?.StartsWith("-", StringComparison.Ordinal) == true;
        var sortField = jsonSort?.TrimStart('-').ToLowerInvariant();
        query = (sortField, sortDescending) switch
        {
            ("id", false) => query.OrderBy(a => a.Id),
            ("id", true) => query.OrderByDescending(a => a.Id),
            ("meterid", false) => query.OrderBy(a => a.MeterId),
            ("meterid", true) => query.OrderByDescending(a => a.MeterId),
            ("title", false) => query.OrderBy(a => a.Title),
            ("title", true) => query.OrderByDescending(a => a.Title),
            ("severity", false) => query.OrderBy(a => a.Severity),
            ("severity", true) => query.OrderByDescending(a => a.Severity),
            ("status", false) => query.OrderBy(a => a.Status),
            ("status", true) => query.OrderByDescending(a => a.Status),
            ("timestamp", false) => query.OrderBy(a => a.Timestamp),
            _ => query.OrderByDescending(a => a.Timestamp)
        };

        var alerts = await query
            .Select(a => new
            {
                id = a.Id.ToString(),
                meterId = a.MeterId.HasValue ? a.MeterId.Value.ToString() : "",
                meterNumber = a.Meter != null ? a.Meter.MeterNumber : "",
                customerName = a.Meter != null ? a.Meter.Owner.Name : "",
                zoneId = a.ZoneId.ToString(),
                title = a.Title,
                description = a.Message,
                severity = a.Severity.ToString(),
                status = a.Status.ToString(),
                timestamp = a.Timestamp.ToString("O")
            })
            .ToListAsync(cancellationToken);

        return jsonPage.HasValue
            ? Ok(FrontendCompatController.ToJsonPage(alerts, jsonPage.Value, jsonPerPage))
            : Ok(alerts);
    }
}
