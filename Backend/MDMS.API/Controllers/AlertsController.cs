using MDMS.Application.DTOs.Alerts;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using MDMS.Infrastructure.Services;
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
    private readonly IAlertWorkflowService _alertWorkflow;
    private readonly ICurrentUserService _currentUser;
    private readonly MdmsDbContext _db;

    public AlertsController(
        IZoneAdminReadService zoneAdminReadService,
        IAlertWorkflowService alertWorkflow,
        ICurrentUserService currentUser,
        MdmsDbContext db)
    {
        _zoneAdminReadService = zoneAdminReadService;
        _alertWorkflow = alertWorkflow;
        _currentUser = currentUser;
        _db = db;
    }

    /// <summary>
    /// Lists alerts (Zone Admins: own zone only). Filters: severity (incl. legacy Warning/Info),
    /// status, rule (e.g. HIGH_CONSUMPTION, or "MANUAL" for alerts without a rule), meter
    /// (meter number or id), search. Sort with _sort: priority (unresolved + most severe first),
    /// timestamp, severity, status, id, meterId, title; prefix "-" for descending.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAlerts(
        [FromQuery] string? scope = null,
        [FromQuery] string? zoneId = null,
        [FromQuery] string? severity = null,
        [FromQuery] string? status = null,
        [FromQuery] string? rule = null,
        [FromQuery] string? meter = null,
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
        var user = await RequireActiveUserAsync(cancellationToken);

        var (whereSearch, whereFilters) = FrontendCompatController.ParseWhere(where);
        search ??= whereSearch;
        if (string.IsNullOrWhiteSpace(severity) && whereFilters.TryGetValue("severity", out var wsev)) severity = wsev;
        if (string.IsNullOrWhiteSpace(status) && whereFilters.TryGetValue("status", out var wst)) status = wst;
        if (string.IsNullOrWhiteSpace(rule) && whereFilters.TryGetValue("rule", out var wrule)) rule = wrule;
        if (string.IsNullOrWhiteSpace(meter) && whereFilters.TryGetValue("meter", out var wmeter)) meter = wmeter;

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

        // Accepts Critical/High/Medium/Low plus the legacy "Warning" (High+Medium) and "Info" (Low).
        if (AlertSeverities.ParseFilter(severity) is { } severities)
        {
            query = query.Where(a => severities.Contains(a.Severity));
        }

        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            // "Pending"/"Unresolved" = Open or Acknowledged.
            if (status.Equals("Pending", StringComparison.OrdinalIgnoreCase) ||
                status.Equals("Unresolved", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(a => a.Status != AlertStatus.Resolved);
            }
            else if (Enum.TryParse<AlertStatus>(status, true, out var parsedStatus))
            {
                query = query.Where(a => a.Status == parsedStatus);
            }
        }

        if (!string.IsNullOrWhiteSpace(rule) && !rule.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            var ruleCode = rule.Trim().ToUpperInvariant();
            query = ruleCode == "MANUAL"
                ? query.Where(a => a.Rule == null)
                : query.Where(a => a.Rule == ruleCode);
        }

        if (!string.IsNullOrWhiteSpace(meter))
        {
            var meterTerm = meter.Trim().ToLower();
            var meterId = int.TryParse(meterTerm, out var parsedMeterId) ? parsedMeterId : (int?)null;
            query = query.Where(a =>
                a.Meter != null &&
                (a.Meter.MeterNumber.ToLower().Contains(meterTerm) || (meterId.HasValue && a.MeterId == meterId)));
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
        IQueryable<Domain.Entities.Alert> ordered = (sortField, sortDescending) switch
        {
            ("priority", _) => query.OrderByPriority(),
            ("id", false) => query.OrderBy(a => a.Id),
            ("id", true) => query.OrderByDescending(a => a.Id),
            ("meterid", false) => query.OrderBy(a => a.MeterId),
            ("meterid", true) => query.OrderByDescending(a => a.MeterId),
            ("title", false) => query.OrderBy(a => a.Title),
            ("title", true) => query.OrderByDescending(a => a.Title),
            ("severity", false) => query.OrderBy(a => a.Severity == AlertSeverity.Critical ? 0
                : a.Severity == AlertSeverity.High ? 1 : a.Severity == AlertSeverity.Medium ? 2 : 3)
                .ThenByDescending(a => a.Timestamp),
            ("severity", true) => query.OrderByDescending(a => a.Severity == AlertSeverity.Critical ? 0
                : a.Severity == AlertSeverity.High ? 1 : a.Severity == AlertSeverity.Medium ? 2 : 3)
                .ThenByDescending(a => a.Timestamp),
            ("status", false) => query.OrderBy(a => a.Status),
            ("status", true) => query.OrderByDescending(a => a.Status),
            ("timestamp", false) => query.OrderBy(a => a.Timestamp),
            _ => query.OrderByDescending(a => a.Timestamp)
        };

        if (!jsonPage.HasValue)
        {
            return Ok(await ordered.Select(AlertQueries.ToListItem).ToListAsync(cancellationToken));
        }

        // Page in the database; same JSON shape as FrontendCompatController.ToJsonPage.
        var perPage = Math.Clamp(jsonPerPage, 1, 200);
        var total = await query.CountAsync(cancellationToken);
        var pages = Math.Max(1, (int)Math.Ceiling(total / (double)perPage));
        var safePage = Math.Clamp(jsonPage.Value, 1, pages);
        var data = await ordered
            .Skip((safePage - 1) * perPage)
            .Take(perPage)
            .Select(AlertQueries.ToListItem)
            .ToListAsync(cancellationToken);

        return Ok(new
        {
            first = total > 0 ? 1 : 0,
            prev = safePage > 1 ? safePage - 1 : (int?)null,
            next = safePage < pages ? safePage + 1 : (int?)null,
            last = pages,
            pages,
            items = total,
            data
        });
    }

    /// <summary>
    /// Notification delivery records for an alert (who was notified on which channel, sent or
    /// skipped and why). Zone Admins: own zone only.
    /// </summary>
    [HttpGet("{id:int}/deliveries")]
    public async Task<IActionResult> GetDeliveries(int id, CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var zoneId = await _db.Alerts.Where(a => a.Id == id).Select(a => (int?)a.ZoneId).FirstOrDefaultAsync(cancellationToken);
        if (zoneId is null)
        {
            return NotFound(ProblemBody(404, "Not Found", $"Alert {id} was not found."));
        }

        if (user.Role == "ZoneAdmin" && user.ZoneId != zoneId)
        {
            return StatusCode(StatusCodes.Status403Forbidden, ProblemBody(403, "Forbidden", "This alert belongs to another zone."));
        }

        var deliveries = await _db.NotificationDeliveries
            .AsNoTracking()
            .Where(d => d.AlertId == id)
            .OrderBy(d => d.CreatedAt).ThenBy(d => d.UserId).ThenBy(d => d.Channel)
            .Select(d => new
            {
                id = d.Id,
                userId = d.UserId,
                userName = d.User.Name,
                role = d.User.Role.ToString(),
                channel = d.Channel.ToString(),
                recipient = d.Recipient,
                subject = d.Subject,
                status = d.Status.ToString(),
                reason = d.Reason,
                createdAt = d.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return Ok(deliveries);
    }

    /// <summary>Open → Acknowledged. Zone Admin of the alert's zone only; note optional.</summary>
    [Authorize(Roles = "ZoneAdmin")]
    [HttpPost("{id:int}/acknowledge")]
    public Task<IActionResult> Acknowledge(int id, [FromBody] AlertActionRequestDto? request, CancellationToken cancellationToken) =>
        ChangeStatusAsync(id, AlertStatus.Acknowledged, request?.Note, cancellationToken);

    /// <summary>Open/Acknowledged → Resolved. Zone Admin of the alert's zone only; note required.</summary>
    [Authorize(Roles = "ZoneAdmin")]
    [HttpPost("{id:int}/resolve")]
    public Task<IActionResult> Resolve(int id, [FromBody] AlertActionRequestDto? request, CancellationToken cancellationToken) =>
        ChangeStatusAsync(id, AlertStatus.Resolved, request?.Note, cancellationToken);

    /// <summary>Adds a note without changing status. Zone Admin of the alert's zone only.</summary>
    [Authorize(Roles = "ZoneAdmin")]
    [HttpPost("{id:int}/notes")]
    public async Task<IActionResult> AddNote(int id, [FromBody] AlertActionRequestDto? request, CancellationToken cancellationToken)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        return ToActionResult(await _alertWorkflow.AddNoteAsync(id, request?.Note, user, cancellationToken));
    }

    private async Task<IActionResult> ChangeStatusAsync(int id, AlertStatus target, string? note, CancellationToken ct)
    {
        var user = await RequireActiveUserAsync(ct);
        return ToActionResult(await _alertWorkflow.ChangeStatusAsync(id, target, note, user, ct));
    }

    private IActionResult ToActionResult(AlertActionResult result) => result.Outcome switch
    {
        AlertActionOutcome.Ok => Ok(result.Alert),
        AlertActionOutcome.NotFound => NotFound(ProblemBody(404, "Not Found", result.ErrorMessage)),
        AlertActionOutcome.Forbidden => StatusCode(StatusCodes.Status403Forbidden, ProblemBody(403, "Forbidden", result.ErrorMessage)),
        _ when result.ErrorCode == AlertTransitionError.InvalidTransition =>
            Conflict(ProblemBody(409, "Conflict", result.ErrorMessage, result.ErrorCode)),
        _ => BadRequest(ProblemBody(400, "Bad Request", result.ErrorMessage, result.ErrorCode))
    };

    private static ProblemDetails ProblemBody(int status, string title, string? detail, string? code = null)
    {
        var problem = new ProblemDetails { Status = status, Title = title, Detail = detail };
        if (code is not null)
        {
            problem.Extensions["code"] = code;
        }

        return problem;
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
