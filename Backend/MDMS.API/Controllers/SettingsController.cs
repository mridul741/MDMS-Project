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
public sealed class SettingsController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly MdmsDbContext _db;

    public SettingsController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        IEnterpriseAdminReadService enterpriseAdminReadService,
        MdmsDbContext db)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _db = db;
    }

    public sealed record UpdateProfileRequest(
        string Name,
        string? Phone,
        string? Address,
        bool? EmailNotifications,
        bool? SmsNotifications,
        string? ThemePreference,
        string? LanguagePreference);

    public sealed record UpdateZoneSettingsRequest(
        decimal HighConsumptionThreshold,
        decimal LowConsumptionThreshold,
        int AbnormalReadingFrequencyHours,
        int InactiveMeterDurationDays,
        bool EmailEnabled,
        bool SmsEnabled);

    public sealed record UpdateEnterpriseSettingsRequest(
        int DataRetentionDays,
        int AutoLogoutMinutes,
        int AuditLogRetentionDays,
        string TimeZone,
        string DefaultLanguage,
        string Currency,
        bool DefaultEmailNotifications,
        bool DefaultSmsNotifications);

    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile(
        [FromQuery] int? userId,
        CancellationToken cancellationToken = default)
    {
        if (!userId.HasValue && int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var sessionUserId))
        {
            userId = sessionUserId;
        }

        var result = await _endUserReadService.GetProfileAsync(userId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "User profile was not found." })
            : Ok(result);
    }

    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
        {
            return Unauthorized();
        }

        var user = await _db.Users
            .Include(u => u.NotificationPreference)
            .FirstOrDefaultAsync(u => u.Id == userId, cancellationToken);

        if (user is null)
        {
            return NotFound(new { message = "User not found." });
        }

        user.Name = request.Name.Trim();
        if (request.Phone is not null) user.Phone = request.Phone.Trim();
        if (request.Address is not null) user.Address = request.Address.Trim();
        if (!string.IsNullOrWhiteSpace(request.ThemePreference)) user.ThemePreference = request.ThemePreference.Trim();
        if (!string.IsNullOrWhiteSpace(request.LanguagePreference)) user.LanguagePreference = request.LanguagePreference.Trim();

        if (request.EmailNotifications.HasValue || request.SmsNotifications.HasValue)
        {
            if (user.NotificationPreference is null)
            {
                user.NotificationPreference = new UserNotificationPreference
                {
                    UserId = user.Id,
                    EmailEnabled = request.EmailNotifications ?? true,
                    SmsEnabled = request.SmsNotifications ?? false
                };
                _db.UserNotificationPreferences.Add(user.NotificationPreference);
            }
            else
            {
                if (request.EmailNotifications.HasValue) user.NotificationPreference.EmailEnabled = request.EmailNotifications.Value;
                if (request.SmsNotifications.HasValue) user.NotificationPreference.SmsEnabled = request.SmsNotifications.Value;
            }
        }

        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "Profile updated successfully." });
    }

    [HttpGet("zone")]
    public async Task<IActionResult> GetZoneSettings(
        [FromQuery] int? zoneId = null,
        CancellationToken cancellationToken = default)
    {
        if (User.IsInRole("zone") && int.TryParse(User.FindFirstValue("zoneId"), out var sessionZoneId))
        {
            zoneId = sessionZoneId;
        }

        var result = await _zoneAdminReadService.GetZoneSettingsAsync(zoneId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Zone settings were not found." })
            : Ok(result);
    }

    [Authorize(Roles = "zone")]
    [HttpPut("zone")]
    public async Task<IActionResult> UpdateZoneSettings([FromBody] UpdateZoneSettingsRequest request, CancellationToken cancellationToken)
    {
        if (!int.TryParse(User.FindFirstValue("zoneId"), out var zoneId))
        {
            return Forbid();
        }

        var setting = await _db.ZoneSettings.FirstOrDefaultAsync(s => s.ZoneId == zoneId, cancellationToken);
        if (setting is null)
        {
            setting = new ZoneSetting { ZoneId = zoneId };
            _db.ZoneSettings.Add(setting);
        }

        setting.HighConsumptionThreshold = request.HighConsumptionThreshold;
        setting.LowConsumptionThreshold = request.LowConsumptionThreshold;
        setting.AbnormalReadingFrequencyHours = request.AbnormalReadingFrequencyHours;
        setting.InactiveMeterDurationDays = request.InactiveMeterDurationDays;
        setting.EmailEnabled = request.EmailEnabled;
        setting.SmsEnabled = request.SmsEnabled;

        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "Zone settings saved successfully." });
    }

    [HttpGet("enterprise")]
    public async Task<IActionResult> GetEnterpriseSettings(CancellationToken cancellationToken = default)
    {
        var result = await _enterpriseAdminReadService.GetEnterpriseSettingsAsync(cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Enterprise settings were not found." })
            : Ok(result);
    }

    [Authorize(Roles = "enterprise")]
    [HttpPut("enterprise")]
    public async Task<IActionResult> UpdateEnterpriseSettings([FromBody] UpdateEnterpriseSettingsRequest request, CancellationToken cancellationToken)
    {
        var setting = await _db.EnterpriseSettings.FirstOrDefaultAsync(cancellationToken);
        if (setting is null)
        {
            setting = new EnterpriseSetting();
            _db.EnterpriseSettings.Add(setting);
        }

        setting.DataRetentionDays = request.DataRetentionDays;
        setting.AutoLogoutMinutes = request.AutoLogoutMinutes;
        setting.AuditLogRetentionDays = request.AuditLogRetentionDays;
        setting.TimeZone = request.TimeZone.Trim();
        setting.DefaultLanguage = request.DefaultLanguage.Trim();
        setting.Currency = request.Currency.Trim();
        setting.DefaultEmailNotifications = request.DefaultEmailNotifications;
        setting.DefaultSmsNotifications = request.DefaultSmsNotifications;

        await _db.SaveChangesAsync(cancellationToken);
        return Ok(new { message = "Enterprise settings saved successfully." });
    }
}
