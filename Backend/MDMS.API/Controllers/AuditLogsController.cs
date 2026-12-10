using System.Text.Json.Nodes;
using MDMS.Domain.Enums;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

/// <summary>
/// Read side of the shared audit log (Enterprise Admins). Writing: IAuditLogger (backend) or
/// POST /api/audit-logs (frontend / simulator) — see AuditEventsController.
/// </summary>
[Authorize(Policy = "EnterpriseOnly")]
[ApiController]
[Route("api/audit-logs")]
public sealed class AuditLogsController : ControllerBase
{
    private const int DefaultLimit = 20;
    private const int MaxLimit = 100;

    private readonly MdmsDbContext _db;

    public AuditLogsController(MdmsDbContext db)
    {
        _db = db;
    }

    /// <summary>
    /// Audit events, newest first, paged on the server.
    /// Query: _page (1-based), _limit (max 100), from / to (yyyy-MM-dd, whole days in the
    /// Enterprise time zone), action (one or more, comma-separated), user (actor name contains, or
    /// actor id), result (SUCCESS | FAILURE), resourceType, q (search across description,
    /// resource, actor, action and log id).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery(Name = "_page")] int page = 1,
        [FromQuery(Name = "_limit")] int limit = DefaultLimit,
        [FromQuery] string? from = null,
        [FromQuery] string? to = null,
        [FromQuery] string? action = null,
        [FromQuery] string? user = null,
        [FromQuery] string? result = null,
        [FromQuery] string? resourceType = null,
        [FromQuery] string? q = null,
        CancellationToken cancellationToken = default)
    {
        page = Math.Max(1, page);
        limit = Math.Clamp(limit, 1, MaxLimit);

        var query = _db.AuditLogs.AsNoTracking().AsQueryable();

        var timeZone = await GetEnterpriseTimeZoneAsync(cancellationToken);
        if (TryParseDay(from, out var fromDay))
        {
            var fromUtc = LocalDayStartUtc(fromDay, timeZone);
            query = query.Where(l => l.Timestamp >= fromUtc);
        }

        if (TryParseDay(to, out var toDay))
        {
            var toExclusiveUtc = LocalDayStartUtc(toDay.AddDays(1), timeZone);
            query = query.Where(l => l.Timestamp < toExclusiveUtc);
        }

        var actions = (action ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(a => !a.Equals("All", StringComparison.OrdinalIgnoreCase))
            .Select(a => a.ToUpperInvariant())
            .ToList();
        if (actions.Count > 0)
        {
            query = query.Where(l => actions.Contains(l.Action));
        }

        if (!string.IsNullOrWhiteSpace(user))
        {
            var term = user.Trim().ToLower();
            var actorId = int.TryParse(term, out var parsedId) ? parsedId : (int?)null;
            query = query.Where(l =>
                l.UserName.ToLower().Contains(term) || (actorId.HasValue && l.UserId == actorId));
        }

        var status = ParseResult(result);
        if (status.HasValue)
        {
            query = query.Where(l => l.Status == status.Value);
        }

        if (!string.IsNullOrWhiteSpace(resourceType) && !resourceType.Equals("All", StringComparison.OrdinalIgnoreCase))
        {
            var type = resourceType.Trim();
            query = query.Where(l => l.ResourceType == type);
        }

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(l =>
                l.Description.ToLower().Contains(term) ||
                l.ResourceType.ToLower().Contains(term) ||
                (l.ResourceId != null && l.ResourceId.ToLower().Contains(term)) ||
                l.UserName.ToLower().Contains(term) ||
                l.Action.ToLower().Contains(term) ||
                l.LogCode.ToLower().Contains(term));
        }

        var counts = await query
            .GroupBy(l => l.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        var total = counts.Sum(c => c.Count);
        var pages = Math.Max(1, (int)Math.Ceiling(total / (double)limit));

        var rows = await query
            .OrderByDescending(l => l.Timestamp)
            .ThenByDescending(l => l.Id)
            .Skip((page - 1) * limit)
            .Take(limit)
            .Select(l => new
            {
                l.LogCode,
                l.Timestamp,
                l.UserId,
                l.UserName,
                l.ActorRole,
                l.Action,
                l.ResourceType,
                l.ResourceId,
                l.Description,
                l.Status,
                l.Metadata
            })
            .ToListAsync(cancellationToken);

        return Ok(new
        {
            data = rows.Select(l => new
            {
                id = l.LogCode,
                timestamp = DateTime.SpecifyKind(l.Timestamp, DateTimeKind.Utc),
                actorId = l.UserId,
                actorName = l.UserName,
                actorRole = l.ActorRole,
                action = l.Action,
                resourceType = l.ResourceType,
                resourceId = l.ResourceId,
                description = l.Description,
                result = l.Status == AuditStatus.Success ? "SUCCESS" : "FAILURE",
                metadata = ParseMetadata(l.Metadata)
            }),
            page,
            limit,
            total,
            pages,
            summary = new
            {
                success = counts.Where(c => c.Status == AuditStatus.Success).Sum(c => c.Count),
                failure = counts.Where(c => c.Status != AuditStatus.Success).Sum(c => c.Count)
            }
        });
    }

    /// <summary>Action codes for the filter: the shared vocabulary plus any others already recorded.</summary>
    [HttpGet("actions")]
    public async Task<IActionResult> GetActions(CancellationToken cancellationToken)
    {
        var recorded = await _db.AuditLogs.AsNoTracking().Select(l => l.Action).Distinct().ToListAsync(cancellationToken);
        return Ok(AuditActions.Known.Union(recorded).OrderBy(a => a).ToList());
    }

    internal static AuditStatus? ParseResult(string? result) => result?.Trim().ToUpperInvariant() switch
    {
        "SUCCESS" => AuditStatus.Success,
        "FAILURE" or "FAILED" => AuditStatus.Failed,
        _ => null
    };

    private static JsonNode? ParseMetadata(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            return JsonNode.Parse(json);
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }
    }

    private static bool TryParseDay(string? value, out DateOnly day) =>
        DateOnly.TryParseExact(value?.Trim(), "yyyy-MM-dd", out day);

    private static DateTime LocalDayStartUtc(DateOnly day, TimeZoneInfo timeZone) =>
        TimeZoneInfo.ConvertTimeToUtc(day.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified), timeZone);

    private async Task<TimeZoneInfo> GetEnterpriseTimeZoneAsync(CancellationToken ct)
    {
        var id = await _db.EnterpriseSettings.AsNoTracking().OrderBy(s => s.Id).Select(s => s.TimeZone).FirstOrDefaultAsync(ct);
        try
        {
            return string.IsNullOrWhiteSpace(id) ? TimeZoneInfo.Utc : TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.Utc;
        }
        catch (InvalidTimeZoneException)
        {
            return TimeZoneInfo.Utc;
        }
    }
}
