using System.Collections.Concurrent;
using System.Text.Json;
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

    public sealed record CreateMailDto(string To, string Subject, string Body, string? Link, string? Type);

    public FrontendCompatController(
        MdmsDbContext db,
        ICurrentUserService currentUser,
        IDevMailboxService devMailbox)
    {
        _db = db;
        _currentUser = currentUser;
        _devMailbox = devMailbox;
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
        var resolvedZoneId = ParseZoneId(zoneId);
        if (current.Role == "ZoneAdmin")
        {
            resolvedZoneId = current.ZoneId
                ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }
        else if (current.Role == "Customer")
        {
            resolvedZoneId = current.ZoneId
                ?? throw new UnauthorizedAccessException("Customer has no assigned zone.");
        }

        var zonesQuery = _db.Zones.AsNoTracking().AsQueryable();
        if (resolvedZoneId.HasValue)
        {
            zonesQuery = zonesQuery.Where(z => z.Id == resolvedZoneId.Value);
        }

        var zones = await zonesQuery.OrderBy(z => z.Id).ToListAsync(cancellationToken);
        var readingQuery = _db.MeterReadings.AsNoTracking().Include(r => r.Meter).AsQueryable();
        if (resolvedZoneId.HasValue)
        {
            readingQuery = readingQuery.Where(r => r.Meter.ZoneId == resolvedZoneId.Value);
        }
        if (current.Role == "Customer")
        {
            readingQuery = readingQuery.Where(r => r.Meter.OwnerId == current.DomainUserId);
        }
        var readings = await readingQuery.ToListAsync(cancellationToken);

        var now = DateTime.UtcNow;
        var result = zones.Select(z =>
        {
            var zr = readings.Where(r => r.Meter.ZoneId == z.Id).ToList();
            return new
            {
                id = z.Id.ToString(),
                zoneId = z.Id.ToString(),
                zoneName = z.Name,
                daily = Math.Round(zr.Where(r => r.ReadingTimestamp >= now.AddDays(-1)).Sum(r => r.ReadingValue), 2),
                weekly = Math.Round(zr.Where(r => r.ReadingTimestamp >= now.AddDays(-7)).Sum(r => r.ReadingValue), 2),
                monthly = Math.Round(zr.Where(r => r.ReadingTimestamp >= now.AddDays(-30)).Sum(r => r.ReadingValue), 2)
            };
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

    [Authorize]
    [HttpGet("hourlyReadings")]
    public async Task<IActionResult> GetHourlyReadings(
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
        var query = _db.MeterReadings.AsNoTracking().Include(r => r.Meter).AsQueryable();
        if (current.Role == "ZoneAdmin")
        {
            var zoneId = current.ZoneId
                ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
            query = query.Where(r => r.Meter.ZoneId == zoneId);
        }
        else if (current.Role == "Customer")
        {
            if (cid > 0 && cid != current.DomainUserId)
            {
                throw new UnauthorizedAccessException("Customer cannot access another customer's readings.");
            }
            query = query.Where(r => r.Meter.OwnerId == current.DomainUserId);
        }
        else if (cid > 0)
        {
            query = query.Where(r => r.Meter.OwnerId == cid);
        }

        var items = await query
            .OrderBy(r => r.ReadingTimestamp)
            .Take(2000)
            .Select(r => new
            {
                id = r.Id.ToString(),
                customerId = r.Meter.OwnerId.ToString(),
                meterId = r.MeterId.ToString(),
                zoneId = r.Meter.ZoneId.ToString(),
                timestamp = r.ReadingTimestamp.ToString("O"),
                units = r.ReadingValue
            })
            .ToListAsync(cancellationToken);

        return Ok(items);
    }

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
            defaultEmailNotifications = s.DefaultEmailNotifications,
            defaultSmsNotifications = s.DefaultSmsNotifications
        });
    }
}
