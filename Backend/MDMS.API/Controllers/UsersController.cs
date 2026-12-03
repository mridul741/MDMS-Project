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
public sealed class UsersController : ControllerBase
{
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly MdmsDbContext _db;

    public UsersController(IEnterpriseAdminReadService enterpriseAdminReadService, MdmsDbContext db)
    {
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _db = db;
    }

    public sealed record UpdateUserStatusRequest(string Status);

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] int? year = null,
        CancellationToken cancellationToken = default)
    {
        var result = await _enterpriseAdminReadService.GetUsersAsync(year, cancellationToken);
        return Ok(result);
    }

    [Authorize(Roles = "enterprise")]
    [HttpPatch("{id:int}/status")]
    public async Task<IActionResult> UpdateUserStatus(
        int id,
        [FromBody] UpdateUserStatusRequest request,
        CancellationToken cancellationToken = default)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == id, cancellationToken);
        if (user is null)
        {
            return NotFound(new { message = $"User {id} was not found." });
        }

        var nextStatus = request.Status.Equals("Active", StringComparison.OrdinalIgnoreCase)
            ? EntityStatus.Active
            : EntityStatus.Deactivated;

        user.Status = nextStatus;
        user.DeactivatedAtUtc = nextStatus == EntityStatus.Deactivated ? DateTime.UtcNow : null;

        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId);
        var actorName = User.FindFirstValue(ClaimTypes.Name) ?? "Enterprise Admin";
        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"AUD-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            Timestamp = DateTime.UtcNow,
            UserId = actorId > 0 ? actorId : null,
            UserName = actorName,
            Action = nextStatus == EntityStatus.Active ? "Activate User" : "Deactivate User",
            Resource = $"User:{user.Email}",
            Status = AuditStatus.Success
        });

        await _db.SaveChangesAsync(cancellationToken);

        return Ok(new
        {
            id = user.Id,
            status = nextStatus == EntityStatus.Active ? "Active" : "Inactive",
            deactivatedAtUtc = user.DeactivatedAtUtc
        });
    }
}
