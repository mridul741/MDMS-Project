using System.Security.Claims;
using MDMS.API.Security;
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
public sealed class AuthController : ControllerBase
{
    private readonly MdmsDbContext _db;
    private readonly JwtTokenService _jwt;

    public AuthController(MdmsDbContext db, JwtTokenService jwt)
    {
        _db = db;
        _jwt = jwt;
    }

    public sealed record LoginRequest(string Email, string Password);
    public sealed record ForgotPasswordRequest(string Email);
    public sealed record ResetPasswordRequest(string Token, string NewPassword);
    public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { message = "Email and password are required." });
        }

        var user = await _db.Users
            .Include(u => u.Zone)
            .FirstOrDefaultAsync(u => u.Email.ToLower() == email, cancellationToken);

        if (user is null)
        {
            return Unauthorized(new { message = "No account found with that email address." });
        }

        if (!PasswordHashing.Verify(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { message = "Incorrect password. Please try again." });
        }

        if (user.Status != EntityStatus.Active)
        {
            return StatusCode(StatusCodes.Status403Forbidden, new
            {
                message = "Your account has been deactivated. Contact your administrator."
            });
        }

        var token = _jwt.CreateToken(user);
        return Ok(new
        {
            token,
            user = ToAuthUserDto(user)
        });
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken cancellationToken)
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdStr, out var userId))
        {
            return Unauthorized();
        }

        var user = await _db.Users
            .Include(u => u.Zone)
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user is null || user.Status != EntityStatus.Active)
        {
            return Unauthorized(new { message = "Session is no longer active." });
        }

        return Ok(ToAuthUserDto(user));
    }

    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request, CancellationToken cancellationToken)
    {
        var email = request.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        if (!string.IsNullOrWhiteSpace(email))
        {
            var user = await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == email, cancellationToken);
            if (user is not null)
            {
                var token = Guid.NewGuid().ToString("N");
                var resetPath = $"/reset-password/{token}";

                _db.PasswordResetTokens.Add(new PasswordResetToken
                {
                    Token = token,
                    UserId = user.Id,
                    Email = user.Email,
                    ExpiresAtUtc = DateTime.UtcNow.AddMinutes(30),
                    Used = false,
                    CreatedAtUtc = DateTime.UtcNow
                });

                _db.MailMessages.Add(new MailMessage
                {
                    To = user.Email,
                    Subject = "MDMS Password Reset Request",
                    Body = $"Hello {user.Name},\n\nWe received a request to reset your MDMS password. This link is valid for 30 minutes and can be used only once:\n{resetPath}",
                    Link = resetPath,
                    Type = "reset",
                    CreatedAtUtc = DateTime.UtcNow
                });

                await _db.SaveChangesAsync(cancellationToken);
            }
        }

        // Never reveal whether an email exists.
        return Ok(new { message = "If an account with that email exists, a reset link has been sent." });
    }

    [HttpGet("validate-reset-token")]
    public async Task<IActionResult> ValidateResetToken([FromQuery] string token, CancellationToken cancellationToken)
    {
        var record = await _db.PasswordResetTokens
            .FirstOrDefaultAsync(t => t.Token == token, cancellationToken);

        if (record is null)
        {
            return Ok(new { valid = false, reason = "Invalid reset link." });
        }
        if (record.Used)
        {
            return Ok(new { valid = false, reason = "This reset link has already been used." });
        }
        if (record.ExpiresAtUtc <= DateTime.UtcNow)
        {
            return Ok(new { valid = false, reason = "This reset link has expired." });
        }

        return Ok(new { valid = true });
    }

    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Token) || string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
        {
            return BadRequest(new { message = "Valid token and password (at least 6 characters) are required." });
        }

        var record = await _db.PasswordResetTokens
            .Include(t => t.User)
            .FirstOrDefaultAsync(t => t.Token == request.Token, cancellationToken);

        if (record is null || record.Used || record.ExpiresAtUtc <= DateTime.UtcNow)
        {
            return BadRequest(new { message = "This reset link is invalid, expired, or already used." });
        }

        record.User.PasswordHash = PasswordHashing.Hash(request.NewPassword);
        record.Used = true;

        _db.AuditLogs.Add(new AuditLog
        {
            LogCode = $"AUD-{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}",
            Timestamp = DateTime.UtcNow,
            UserId = record.User.Id,
            UserName = record.User.Name,
            Action = "Reset Password",
            Resource = $"User:{record.User.Email}",
            Status = AuditStatus.Success
        });

        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "Password reset successfully." });
    }

    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken cancellationToken)
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdStr, out var userId))
        {
            return Unauthorized();
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);
        if (user is null)
        {
            return NotFound();
        }

        if (!PasswordHashing.Verify(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new { message = "Current password is incorrect." });
        }

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
        {
            return BadRequest(new { message = "New password must be at least 6 characters." });
        }

        user.PasswordHash = PasswordHashing.Hash(request.NewPassword);
        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "Password updated successfully." });
    }

    public static object ToAuthUserDto(User user) => new
    {
        id = user.Id.ToString(),
        name = user.Name,
        email = user.Email,
        role = JwtTokenService.ToFrontendRole(user.Role),
        zoneId = user.ZoneId?.ToString(),
        zoneName = user.Zone?.Name,
        status = user.Status == EntityStatus.Active ? "Active" : "Inactive",
        themePreference = user.ThemePreference,
        languagePreference = user.LanguagePreference
    };
}
