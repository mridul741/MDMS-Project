using System.Collections.Concurrent;
using System.Text.Json;
using MDMS.API.Services;
using MDMS.Application.DTOs.Readings;
using MDMS.Application.Interfaces;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

/// <summary>
/// Compatibility endpoints so the React frontend's resource paths and _page/_per_page/_where
/// queries work directly against PostgreSQL alongside the typed REST endpoints.
/// </summary>
[ApiController]
[Route("api")]
public sealed class FrontendCompatController : ControllerBase
{
    private readonly MdmsDbContext _db;
    private readonly ICurrentUserService _currentUser;
    private readonly IDevMailboxService _devMailbox;
    private readonly IReadingQueryService _readingQueryService;

    public sealed record CreateMailDto(string To, string Subject, string Body, string? Link, string? Type);

    public FrontendCompatController(
        MdmsDbContext db,
        ICurrentUserService currentUser,
        IDevMailboxService devMailbox,
        IReadingQueryService readingQueryService)
    {
        _db = db;
        _currentUser = currentUser;
        _devMailbox = devMailbox;
        _readingQueryService = readingQueryService;
    }

    internal static int? ParseZoneId(string? zoneIdParam)
    {
        if (string.IsNullOrWhiteSpace(zoneIdParam)) return null;
        if (int.TryParse(zoneIdParam, out var id)) return id;
        var digits = new string(zoneIdParam.Where(char.IsDigit).ToArray());
        return int.TryParse(digits, out var parsed) ? parsed : null;
    }

    internal static object ToJsonPage<T>(List<T> allItems, int page, int perPage)
    {
        var total = allItems.Count;
        var pages = Math.Max(1, (int)Math.Ceiling(total / (double)perPage));
        var safePage = Math.Clamp(page, 1, pages);
        var data = allItems.Skip((safePage - 1) * perPage).Take(perPage).ToList();

        return new
        {
            first = total > 0 ? 1 : 0,
            prev = safePage > 1 ? safePage - 1 : (int?)null,
            next = safePage < pages ? safePage + 1 : (int?)null,
            last = pages,
            pages,
            items = total,
            data
        };
    }

    internal static (string? search, Dictionary<string, string> filters) ParseWhere(string? whereJson)
    {
        string? search = null;
        var filters = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(whereJson)) return (search, filters);

        try
        {
            using var doc = JsonDocument.Parse(whereJson);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return (search, filters);

            foreach (var prop in root.EnumerateObject())
            {
                if (prop.Name == "or" && prop.Value.ValueKind == JsonValueKind.Array)
                {
                    foreach (var item in prop.Value.EnumerateArray())
                    {
                        foreach (var inner in item.EnumerateObject())
                        {
                            if (inner.Value.ValueKind == JsonValueKind.Object &&
                                inner.Value.TryGetProperty("contains", out var containsVal))
                            {
                                search = containsVal.GetString();
                                break;
                            }
                        }
                        if (search is not null) break;
                    }
                }
                else if (prop.Value.ValueKind == JsonValueKind.Object)
                {
                    foreach (var op in prop.Value.EnumerateObject())
                    {
                        var val = op.Value.ToString();
                        if (!string.IsNullOrWhiteSpace(val))
                        {
                            filters[prop.Name] = val;
                        }
                    }
                }
            }
        }
        catch
        {
            // Ignore malformed _where JSON
        }

        return (search, filters);
    }

    [HttpGet("mails")]
    public IActionResult GetMails()
    {
        return Ok(_devMailbox.GetAll());
    }

    [HttpPost("mails")]
    public IActionResult CreateMail([FromBody] CreateMailDto request)
    {
        var item = _devMailbox.Enqueue(
            request.To,
            request.Subject,
            request.Body,
            request.Link,
            string.IsNullOrWhiteSpace(request.Type) ? "credentials" : request.Type);
        return Ok(item);
    }

    [Authorize]
    [HttpGet("endUsers")]
    public async Task<IActionResult> GetEndUsers(
        [FromQuery] string? zoneId = null,
        [FromQuery(Name = "_page")] int? page = null,
        [FromQuery(Name = "_per_page")] int perPage = 10,
        [FromQuery(Name = "_sort")] string? sort = null,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var current = await _currentUser.GetCurrentUserAsync(cancellationToken);
        var (search, filters) = ParseWhere(where);
        var resolvedZoneId = ParseZoneId(zoneId ?? filters.GetValueOrDefault("zoneId"));
        if (current?.Role == "ZoneAdmin" && current.ZoneId.HasValue)
        {
            resolvedZoneId = current.ZoneId.Value;
        }

        var query = _db.Users.AsNoTracking().Where(u => u.Role == UserRole.Customer);
        if (current?.Role == "Customer")
        {
            query = query.Where(u => u.Id == current.DomainUserId);
        }
        else if (resolvedZoneId.HasValue)
        {
            query = query.Where(u => u.ZoneId == resolvedZoneId.Value);
        }

        if (filters.TryGetValue("status", out var statusFilter))
        {
            var target = statusFilter.Equals("Active", StringComparison.OrdinalIgnoreCase)
                ? EntityStatus.Active
                : EntityStatus.Deactivated;
            query = query.Where(u => u.Status == target);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.Name.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term) ||
                u.Id.ToString().Contains(term));
        }

        var descending = sort?.StartsWith("-", StringComparison.Ordinal) == true;
        var field = sort?.TrimStart('-').ToLowerInvariant();
        query = (field, descending) switch
        {
            ("name", false) => query.OrderBy(u => u.Name),
            ("name", true) => query.OrderByDescending(u => u.Name),
            ("email", false) => query.OrderBy(u => u.Email),
            ("email", true) => query.OrderByDescending(u => u.Email),
            ("status", false) => query.OrderBy(u => u.Status),
            ("status", true) => query.OrderByDescending(u => u.Status),
            ("zoneid", false) => query.OrderBy(u => u.ZoneId),
            ("zoneid", true) => query.OrderByDescending(u => u.ZoneId),
            ("createdat", false) => query.OrderBy(u => u.CreatedAtUtc),
            ("createdat", true) => query.OrderByDescending(u => u.CreatedAtUtc),
            ("phone", false) => query.OrderBy(u => u.Phone),
            ("phone", true) => query.OrderByDescending(u => u.Phone),
            ("id", true) => query.OrderByDescending(u => u.Id),
            _ => query.OrderBy(u => u.Id)
        };

        var items = await query
            .Select(u => new
            {
                id = u.Id.ToString(),
                name = u.Name,
                email = u.Email,
                phone = u.Phone,
                zoneId = u.ZoneId.HasValue ? u.ZoneId.Value.ToString() : "",
                status = u.Status == EntityStatus.Active ? "Active" : "Inactive",
                createdAt = u.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return page.HasValue ? Ok(ToJsonPage(items, page.Value, perPage)) : Ok(items);
    }

    [Authorize]
    [HttpGet("endUsers/{id:int}")]
    public async Task<IActionResult> GetEndUserById(int id, CancellationToken cancellationToken)
    {
        var u = await _db.Users.AsNoTracking()
            .Include(x => x.NotificationPreference)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (u is null) return NotFound();

        return Ok(new
        {
            id = u.Id.ToString(),
            name = u.Name,
            email = u.Email,
            phone = u.Phone,
            zoneId = u.ZoneId?.ToString() ?? "",
            status = u.Status == EntityStatus.Active ? "Active" : "Inactive",
            createdAt = u.CreatedAtUtc,
            notificationPreferences = new
            {
                email = u.NotificationPreference?.EmailEnabled ?? true,
                sms = u.NotificationPreference?.SmsEnabled ?? false,
                billReminders = true,
                consumptionAlerts = true
            }
        });
    }

    [Authorize]
    [HttpGet("zoneAdmins")]
    public async Task<IActionResult> GetZoneAdmins(
        [FromQuery(Name = "_page")] int? page = null,
        [FromQuery(Name = "_per_page")] int perPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (search, filters) = ParseWhere(where);
        var query = _db.Users.AsNoTracking().Where(u => u.Role == UserRole.ZoneAdmin);

        if (filters.TryGetValue("status", out var statusFilter))
        {
            var target = statusFilter.Equals("Active", StringComparison.OrdinalIgnoreCase)
                ? EntityStatus.Active
                : EntityStatus.Deactivated;
            query = query.Where(u => u.Status == target);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u => u.Name.ToLower().Contains(term) || u.Email.ToLower().Contains(term));
        }

        var items = await query
            .OrderBy(u => u.Id)
            .Select(u => new
            {
                id = u.Id.ToString(),
                name = u.Name,
                email = u.Email,
                zoneId = u.ZoneId.HasValue ? u.ZoneId.Value.ToString() : "",
                status = u.Status == EntityStatus.Active ? "Active" : "Inactive",
                createdAt = u.CreatedAtUtc
            })
            .ToListAsync(cancellationToken);

        return page.HasValue ? Ok(ToJsonPage(items, page.Value, perPage)) : Ok(items);
    }

    [Authorize]
    [HttpGet("auditLogs")]
    public async Task<IActionResult> GetAuditLogs(
        [FromQuery(Name = "_page")] int? page = null,
        [FromQuery(Name = "_per_page")] int perPage = 10,
        [FromQuery(Name = "_where")] string? where = null,
        CancellationToken cancellationToken = default)
    {
        var (search, filters) = ParseWhere(where);
        var query = _db.AuditLogs.AsNoTracking().AsQueryable();

        if (filters.TryGetValue("status", out var statusFilter) &&
            Enum.TryParse<AuditStatus>(statusFilter, true, out var parsedStatus))
        {
            query = query.Where(a => a.Status == parsedStatus);
        }

        if (filters.TryGetValue("user", out var userFilter) && !string.IsNullOrWhiteSpace(userFilter))
        {
            var userTerm = userFilter.Trim().ToLower();
            query = query.Where(a => a.UserName.ToLower().Contains(userTerm));
        }

        if (filters.TryGetValue("fromDate", out var fromStr) &&
            DateTime.TryParse(fromStr, out var fromDate))
        {
            var fromUtc = DateTime.SpecifyKind(fromDate.Date, DateTimeKind.Utc);
            query = query.Where(a => a.Timestamp >= fromUtc);
        }

        if (filters.TryGetValue("toDate", out var toStr) &&
            DateTime.TryParse(toStr, out var toDate))
        {
            var toExclusiveUtc = DateTime.SpecifyKind(toDate.Date.AddDays(1), DateTimeKind.Utc);
            query = query.Where(a => a.Timestamp < toExclusiveUtc);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(a =>
                a.LogCode.ToLower().Contains(term) ||
                a.UserName.ToLower().Contains(term) ||
                a.Action.ToLower().Contains(term) ||
                a.Resource.ToLower().Contains(term));
        }

        var items = await query
            .OrderByDescending(a => a.Timestamp)
            .Select(a => new
            {
                id = a.LogCode,
                timestamp = a.Timestamp,
                user = a.UserName,
                action = a.Action,
                resource = a.Resource,
                status = a.Status == AuditStatus.Success ? "Success" : "Failed"
            })
            .ToListAsync(cancellationToken);

        return page.HasValue ? Ok(ToJsonPage(items, page.Value, perPage)) : Ok(items);
    }

    [Authorize]
    [HttpGet("zoneConsumption")]
    public async Task<IActionResult> GetZoneConsumption(
        [FromQuery] string? zoneId = null,
        CancellationToken cancellationToken = default)
    {
        var current = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!current.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }
        // Consumption (kWh) over the last 1/7/30 days = register movement per meter, summed per
        // zone. Computed with index lookups instead of loading every reading.
        var scope = current.Role == "Customer"
            ? new ReadingScope(
                current.ZoneId ?? throw new UnauthorizedAccessException("Customer has no assigned zone."),
                current.DomainUserId)
            : ReadingScopeResolver.Resolve(current, ParseZoneId(zoneId), null, null);

        var zones = await _readingQueryService.GetZoneConsumptionAsync(scope, cancellationToken);
        var result = zones.Select(z => new
        {
            id = z.ZoneId.ToString(),
            zoneId = z.ZoneId.ToString(),
            zoneName = z.ZoneName,
            daily = z.Daily,
            weekly = z.Weekly,
            monthly = z.Monthly
        });

        return Ok(result);
    }

    [Authorize]
    [HttpGet("billDays")]
    public async Task<IActionResult> GetBillDays(
        [FromQuery] string? customerId = null,
        CancellationToken cancellationToken = default)
    {
        var current = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!current.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }
        int.TryParse(customerId, out var cid);
        var query = _db.BillDays.AsNoTracking().Include(d => d.Bill).AsQueryable();
        if (current.Role == "ZoneAdmin")
        {
            var zoneId = current.ZoneId
                ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
            query = query.Where(d => d.Bill.Meter.ZoneId == zoneId);
        }
        else if (current.Role == "Customer")
        {
            if (cid > 0 && cid != current.DomainUserId)
            {
                throw new UnauthorizedAccessException("Customer cannot access another customer's readings.");
            }
            query = query.Where(d => d.Bill.CustomerId == current.DomainUserId);
        }
        else if (cid > 0)
        {
            query = query.Where(d => d.Bill.CustomerId == cid);
        }

        var items = await query
            .OrderBy(d => d.Date)
            .Select(d => new
            {
                id = d.Id.ToString(),
                customerId = d.Bill.CustomerId.ToString(),
                meterId = d.Bill.MeterId.ToString(),
                zoneId = d.Bill.Meter.ZoneId.ToString(),
                date = d.Date.ToString("yyyy-MM-dd"),
                units = d.ConsumptionKwh
            })
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

    /// <summary>
    /// Hourly consumption (kWh per meter per UTC hour) for a bounded window.
    /// Query: from / to (ISO, default: start of yesterday UTC → now, max 7 days),
    /// zoneId, customerId, meterId, groupBy=zone (sum meters per zone).
    /// Each row's <c>units</c> is kWh consumed in the hour starting at <c>timestamp</c>.
    /// </summary>
    [Authorize]
    [HttpGet("hourlyReadings")]
    public async Task<IActionResult> GetHourlyReadings(
        [FromQuery] string? customerId = null,
        [FromQuery] string? zoneId = null,
        [FromQuery] string? meterId = null,
        [FromQuery] DateTime? from = null,
        [FromQuery] DateTime? to = null,
        [FromQuery] string? groupBy = null,
        CancellationToken cancellationToken = default)
    {
        var current = await _currentUser.GetCurrentUserAsync(cancellationToken)
            ?? throw new UnauthorizedAccessException("User account is not available.");
        if (!current.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var scope = ReadingScopeResolver.Resolve(
            current,
            ReadingScopeResolver.ParseId(zoneId),
            ReadingScopeResolver.ParseId(customerId),
            ReadingScopeResolver.ParseId(meterId));

        var now = DateTime.UtcNow;
        var toUtc = to.HasValue ? ToUtc(to.Value) : now.AddMinutes(1);
        var fromUtc = from.HasValue ? ToUtc(from.Value) : now.Date.AddDays(-1);
        var groupByZone = string.Equals(groupBy, "zone", StringComparison.OrdinalIgnoreCase);

        var buckets = await _readingQueryService.GetHourlyConsumptionAsync(
            scope, fromUtc, toUtc, groupByZone, cancellationToken);

        var items = buckets.Select(b => new
        {
            id = groupByZone
                ? $"z{b.ZoneId}-{b.HourStartUtc:yyyyMMddHH}"
                : $"{b.MeterId}-{b.HourStartUtc:yyyyMMddHH}",
            customerId = b.OwnerId?.ToString() ?? string.Empty,
            meterId = b.MeterId?.ToString() ?? string.Empty,
            zoneId = b.ZoneId.ToString(),
            timestamp = b.HourStartUtc.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"),
            units = b.Kwh
        });

        return Ok(items);
    }

    private static DateTime ToUtc(DateTime value) => value.Kind switch
    {
        DateTimeKind.Utc => value,
        DateTimeKind.Local => value.ToUniversalTime(),
        _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
    };

    [Authorize]
    [HttpGet("enterpriseSettings")]
    public async Task<IActionResult> GetEnterpriseSettingsCompat(CancellationToken cancellationToken)
    {
        var s = await _db.EnterpriseSettings.AsNoTracking().FirstOrDefaultAsync(cancellationToken);
        if (s is null) return NotFound();

        return Ok(new
        {
            id = s.Id.ToString(),
            dataRetentionDays = s.DataRetentionDays,
            autoLogoutMinutes = s.AutoLogoutMinutes,
            auditLogRetentionDays = s.AuditLogRetentionDays,
            timeZone = s.TimeZone,
            defaultLanguage = s.DefaultLanguage,
            currency = s.Currency,
            dateFormat = s.DateFormat,
            defaultEmailNotifications = s.DefaultEmailNotifications,
            defaultSmsNotifications = s.DefaultSmsNotifications
        });
    }
}
