using System.IdentityModel.Tokens.Jwt;
using System.Security.Authentication;
using System.Security.Claims;
using System.Text;
using MDMS.Application.DTOs.Auth;
using MDMS.Application.Interfaces;
using MDMS.Application.Settings;
using MDMS.Domain.Entities;
using MDMS.Domain.Enums;
using MDMS.Infrastructure.Data;
using MDMS.Infrastructure.Identity;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace MDMS.Infrastructure.Services;

public sealed class AuthService : IAuthService
{
    private readonly UserManager<ApplicationUser> _userManager;
    private readonly MdmsDbContext _db;
    private readonly JwtSettings _jwt;
    private readonly IEmailService _emailService;

    public AuthService(
        UserManager<ApplicationUser> userManager,
        MdmsDbContext db,
        IOptions<JwtSettings> jwt,
        IEmailService emailService)
    {
        _userManager = userManager;
        _db = db;
        _jwt = jwt.Value;
        _emailService = emailService;
    }

    public async Task<LoginResponseDto> LoginAsync(LoginRequestDto request, CancellationToken ct = default)
    {
        var email = request.Email.Trim();
        var appUser = await _userManager.FindByEmailAsync(email);
        if (appUser is null)
        {
            throw new AuthenticationException("Invalid email or password.");
        }

        var passwordValid = await _userManager.CheckPasswordAsync(appUser, request.Password);
        if (!passwordValid)
        {
            throw new AuthenticationException("Invalid email or password.");
        }

        var domainUser = await _db.Users
            .AsNoTracking()
            .Include(u => u.Zone)
            .FirstOrDefaultAsync(u => u.IdentityUserId == appUser.Id, ct);

        if (domainUser is null)
        {
            throw new AuthenticationException("User profile is not linked.");
        }

        if (!appUser.IsActive || domainUser.Status != EntityStatus.Active)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var expiresAtUtc = DateTime.UtcNow.AddMinutes(_jwt.AccessTokenMinutes);
        var roleName = domainUser.Role.ToString();

        // Include only required claims: sub, role, jti, iss, aud
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, appUser.Id.ToString()),
            new Claim(ClaimTypes.Role, roleName),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.SigningKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: _jwt.Issuer,
            audience: _jwt.Audience,
            claims: claims,
            expires: expiresAtUtc,
            signingCredentials: creds);

        var accessToken = new JwtSecurityTokenHandler().WriteToken(token);

        return new LoginResponseDto(
            AccessToken: accessToken,
            ExpiresAtUtc: expiresAtUtc,
            UserId: domainUser.Id,
            Name: domainUser.Name,
            Email: domainUser.Email,
            Role: roleName,
            ZoneId: domainUser.ZoneId,
            ZoneName: domainUser.Zone?.Name);
    }

    public async Task LogoutAsync(int identityUserId, CancellationToken ct = default)
    {
        var appUser = await _userManager.FindByIdAsync(identityUserId.ToString());
        if (appUser is not null)
        {
            await _userManager.UpdateSecurityStampAsync(appUser);
        }
    }

    public async Task ForgotPasswordAsync(ForgotPasswordRequestDto request, CancellationToken ct = default)
    {
        var email = request.Email.Trim();
        var appUser = await _userManager.FindByEmailAsync(email);
        if (appUser is null || !appUser.IsActive)
        {
            return;
        }

        var domainUser = await _db.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.IdentityUserId == appUser.Id, ct);

        if (domainUser is null || domainUser.Status != EntityStatus.Active)
        {
            return;
        }

        var resetToken = await _userManager.GeneratePasswordResetTokenAsync(appUser);
        await _emailService.SendPasswordResetEmailAsync(email, domainUser.Name, resetToken, ct);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequestDto request, CancellationToken ct = default)
    {
        var appUser = await _userManager.FindByEmailAsync(request.Email.Trim());
        if (appUser is null || !appUser.IsActive)
        {
            throw new ArgumentException("Invalid password reset request.");
        }

        var result = await _userManager.ResetPasswordAsync(appUser, request.Token, request.NewPassword);
        if (!result.Succeeded)
        {
            var errors = string.Join("; ", result.Errors.Select(e => e.Description));
            throw new ArgumentException(errors);
        }
    }

    public async Task ChangePasswordAsync(
        int identityUserId,
        ChangePasswordRequestDto request,
        CancellationToken ct = default)
    {
        var appUser = await _userManager.FindByIdAsync(identityUserId.ToString())
            ?? throw new KeyNotFoundException("User account not found.");

        if (!appUser.IsActive)
        {
            throw new UnauthorizedAccessException("This account is deactivated.");
        }

        var result = await _userManager.ChangePasswordAsync(
            appUser,
            request.CurrentPassword,
            request.NewPassword);

        if (!result.Succeeded)
        {
            var errors = string.Join("; ", result.Errors.Select(e => e.Description));
            throw new ArgumentException(errors);
        }
    }
}
