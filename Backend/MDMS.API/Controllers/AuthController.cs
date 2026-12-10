using MDMS.Application.DTOs.Auth;
using MDMS.Application.Interfaces;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MDMS.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ICurrentUserService _currentUserService;
    private readonly MdmsDbContext _db;
    private readonly IAuditLogger _audit;

    public AuthController(
        IAuthService authService,
        ICurrentUserService currentUserService,
        MdmsDbContext db,
        IAuditLogger audit)
    {
        _authService = authService;
        _currentUserService = currentUserService;
        _db = db;
        _audit = audit;
    }

    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequestDto request, CancellationToken ct)
    {
        LoginResponseDto result;
        try
        {
            result = await _authService.LoginAsync(request, ct);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            // Failed sign-in: record the attempted email (never the password), then rethrow.
            var attempted = request.Email?.Trim() ?? string.Empty;
            await _audit.LogAsync(new AuditEntry(
                AuditActions.Login,
                "Session",
                attempted,
                $"Failed sign-in for {attempted}: {exception.Message}",
                Success: false,
                ActorName: attempted.Length > 0 ? attempted : "unknown",
                ActorRole: "Unknown",
                Metadata: new Dictionary<string, object?> { ["ip"] = HttpContext.Connection.RemoteIpAddress?.ToString() }), ct);
            throw;
        }

        await _audit.LogAsync(new AuditEntry(
            AuditActions.Login,
            "Session",
            result.Email,
            $"{result.Name} signed in",
            ActorId: result.UserId,
            ActorName: result.Name,
            ActorRole: result.Role,
            Metadata: new Dictionary<string, object?> { ["ip"] = HttpContext.Connection.RemoteIpAddress?.ToString() }), ct);
        return Ok(result);
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var current = await _currentUserService.GetCurrentUserAsync(ct);
        if (current is null)
        {
            return Unauthorized(new { message = "Session is no longer active." });
        }

        var user = await _db.Users.AsNoTracking()
            .Include(u => u.Zone)
            .FirstOrDefaultAsync(u => u.Id == current.DomainUserId, ct);

        if (user is null || user.Status != MDMS.Domain.Enums.EntityStatus.Active)
        {
            return Unauthorized(new { message = "Session is no longer active." });
        }

        var role = current.Role switch
        {
            "EnterpriseAdmin" => "enterprise",
            "ZoneAdmin" => "zone",
            _ => "end-user"
        };

        return Ok(new
        {
            id = user.Id.ToString(),
            name = user.Name,
            email = user.Email,
            role,
            zoneId = user.ZoneId?.ToString(),
            zoneName = user.Zone?.Name,
            status = "Active"
        });
    }

    /// <summary>Optional body for logout: why the session ended.</summary>
    public sealed class LogoutRequestDto
    {
        /// <summary>"manual" (default) or "idle-timeout".</summary>
        public string? Reason { get; set; }
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout([FromBody] LogoutRequestDto? request, CancellationToken ct)
    {
        var reason = request?.Reason?.Trim().ToLowerInvariant() switch
        {
            "idle-timeout" => "idle-timeout",
            _ => "manual"
        };
        var identityUserId = _currentUserService.IdentityUserId
            ?? throw new UnauthorizedAccessException("Authenticated user not found.");

        // Resolve the actor before the session is revoked.
        var current = await _currentUserService.GetCurrentUserAsync(ct);

        await _authService.LogoutAsync(identityUserId, ct);

        if (current is not null)
        {
            await _audit.LogAsync(new AuditEntry(
                AuditActions.Logout,
                "Session",
                null,
                reason == "idle-timeout" ? "Signed out automatically after inactivity" : "Signed out",
                ActorId: current.DomainUserId,
                ActorRole: current.Role,
                Metadata: new Dictionary<string, object?> { ["reason"] = reason }), ct);
        }

        return Ok(new AuthMessageResponseDto("Logged out successfully."));
    }

    [AllowAnonymous]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequestDto request, CancellationToken ct)
    {
        await _authService.ForgotPasswordAsync(request, ct);
        return Ok(new AuthMessageResponseDto("If the account exists, a password reset link has been sent."));
    }

    [AllowAnonymous]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequestDto request, CancellationToken ct)
    {
        await _authService.ResetPasswordAsync(request, ct);
        return Ok(new AuthMessageResponseDto("Password has been reset successfully."));
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequestDto request, CancellationToken ct)
    {
        var identityUserId = _currentUserService.IdentityUserId
            ?? throw new UnauthorizedAccessException("Authenticated user not found.");

        await _authService.ChangePasswordAsync(identityUserId, request, ct);
        return Ok(new AuthMessageResponseDto("Password changed successfully."));
    }
}
