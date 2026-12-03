using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class AlertsController : ControllerBase
{
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly MdmsDbContext _db;

    public AlertsController(IZoneAdminReadService zoneAdminReadService, MdmsDbContext db)
    {
        _zoneAdminReadService = zoneAdminReadService;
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
        [FromQuery(Name = "_page")] int? jsonPage = null,
        [FromQuery(Name = "_per_page")] int jsonPerPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (search, whereFilters) = FrontendCompatController.ParseWhere(where);
        if (string.IsNullOrWhiteSpace(severity) && whereFilters.TryGetValue("severity", out var wsev))
        {
            severity = wsev;
        }
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var wst))
        {
            status = wst;
        }

        var resolvedZoneId = FrontendCompatController.ParseZoneId(zoneId);
        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            resolvedZoneId = sessionZoneId;
            scope = "zone";
        }

        if (page.HasValue && !jsonPage.HasValue)
        {
            var result = await _zoneAdminReadService.GetAlertsAsync(
                scope, resolvedZoneId, severity, status, page.Value, pageSize, cancellationToken);
            return Ok(result);
        }

        var query = _db.Alerts.AsNoTracking().AsQueryable();
        if (resolvedZoneId.HasValue)
        {
            query = query.Where(a => a.ZoneId == resolvedZoneId.Value);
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
                a.Id.ToString().Contains(term));
        }

        var alerts = await query
            .OrderByDescending(a => a.Timestamp)
            .Select(a => new
            {
                id = a.Id.ToString(),
                meterId = a.MeterId.HasValue ? a.MeterId.Value.ToString() : "",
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
