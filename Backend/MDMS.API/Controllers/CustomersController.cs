using System.Security.Claims;
using MDMS.Application.Interfaces;
using MDMS.Application.Security;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class CustomersController : ControllerBase
{
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly MdmsDbContext _db;

    public CustomersController(IZoneAdminReadService zoneAdminReadService, MdmsDbContext db)
    {
        _zoneAdminReadService = zoneAdminReadService;
        _db = db;
    }

    public sealed record CreateCustomerRequest(string Name, string Email, string? Phone, string? Address);
    public sealed record UpdateCustomerRequest(string Name, string Email, string? Phone, string? Address);
    public sealed record UpdateCustomerStatusRequest(string Status);

    [HttpGet]
    public async Task<IActionResult> GetCustomers(
        [FromQuery] int? zoneId = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 10,
        CancellationToken cancellationToken = default)
    {
        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            zoneId = sessionZoneId;
        }

        var result = await _zoneAdminReadService.GetCustomersAsync(zoneId, search, page, pageSize, cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetCustomerById(int id, CancellationToken cancellationToken)
    {
        var result = await _zoneAdminReadService.GetCustomerByIdAsync(id, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = $"Customer {id} was not found." })
            : Ok(result);
    }

    // Phase 2 Rule: Only Zone Admin can add customers; Enterprise Admin does NOT add customers.
    [Authorize(Roles = "zone")]
    [HttpPost]
    public async Task<IActionResult> CreateCustomer([FromBody] CreateCustomerRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var zoneId))
        {
            return Forbid();
        }

        var email = request.Email.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == email, cancellationToken))
        {
            return Conflict(new { message = $"A user with email '{request.Email}' already exists." });
        }

        var tempPassword = $"Mdms@{Random.Shared.Next(1000, 9999)}";
        var customer = new User
        {
            Name = request.Name.Trim(),
            Email = request.Email.Trim(),
            Phone = request.Phone?.Trim() ?? "+91-98000-00000",
            Address = request.Address?.Trim() ?? string.Empty,
            PasswordHash = PasswordHashing.Hash(tempPassword),
            Role = UserRole.Customer,
            ZoneId = zoneId,
            Status = EntityStatus.Active,
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.Users.Add(customer);
        await _db.SaveChangesAsync(cancellationToken);

        _db.UserNotificationPreferences.Add(new UserNotificationPreference
        {
            UserId = customer.Id,
            EmailEnabled = true,
            SmsEnabled = false
        });

        _db.MailMessages.Add(new MailMessage
        {
            To = customer.Email,
            Subject = "Your MDMS Customer Account Credentials",
            Body = $"Hello {customer.Name},\n\nYour MDMS customer account has been created.\nLogin Email: {customer.Email}\nTemporary Password: {tempPassword}\n\nPlease sign in and change your password from your profile.",
            Link = "/login",
            Type = "credentials",
            CreatedAtUtc = DateTime.UtcNow
        });

        AddAuditLog("Create Customer", $"Customer:{customer.Email}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return CreatedAtAction(nameof(GetCustomerById), new { id = customer.Id }, new
        {
            id = customer.Id,
            name = customer.Name,
            email = customer.Email,
            zoneId = customer.ZoneId,
            status = "Active"
        });
    }

    [Authorize(Roles = "zone")]
    [HttpPut("{id:int}")]
    public async Task<IActionResult> UpdateCustomer(int id, [FromBody] UpdateCustomerRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            return Forbid();
        }

        var customer = await _db.Users.FirstOrDefaultAsync(
            u => u.Id == id && u.Role == UserRole.Customer && u.ZoneId == sessionZoneId,
            cancellationToken);

        if (customer is null)
        {
            return NotFound(new { message = $"Customer {id} was not found in your zone." });
        }

        var normalizedEmail = request.Email.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Id != id && u.Email.ToLower() == normalizedEmail, cancellationToken))
        {
            return Conflict(new { message = $"A user with email '{request.Email}' already exists." });
        }

        customer.Name = request.Name.Trim();
        customer.Email = request.Email.Trim();
        if (request.Phone is not null) customer.Phone = request.Phone.Trim();
        if (request.Address is not null) customer.Address = request.Address.Trim();

        AddAuditLog("Edit Customer", $"Customer:{customer.Email}", AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new { message = "Customer updated successfully." });
    }

    [Authorize(Roles = "zone")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateCustomerStatus(int id, [FromBody] UpdateCustomerStatusRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            return Forbid();
        }

        var customer = await _db.Users.FirstOrDefaultAsync(
            u => u.Id == id && u.Role == UserRole.Customer && u.ZoneId == sessionZoneId,
            cancellationToken);

        if (customer is null)
        {
            return NotFound(new { message = $"Customer {id} was not found in your zone." });
        }

        var nextStatus = request.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)
            ? EntityStatus.Active
            : EntityStatus.Deactivated;

        customer.Status = nextStatus;
        customer.DeactivatedAtUtc = nextStatus == EntityStatus.Deactivated ? DateTime.UtcNow : null;

        AddAuditLog(
            nextStatus == EntityStatus.Active ? "Activate Customer" : "Deactivate Customer",
            $"Customer:{customer.Email}",
            AuditStatus.Success);
        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new
        {
            id = customer.Id,
            status = nextStatus == EntityStatus.Active ? "Active" : "Inactive"
        });
    }

    private void AddAuditLog(string action, string resource, AuditStatus status)
    {
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId);
        var actorName = User.FindFirstValue(ClaimTypes.Name) ?? "Zone Admin";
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
