using MDMS.Domain.Services;
using MDMS.API.Services;
using MDMS.Application.DTOs.Crud;
using MDMS.Application.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MDMS.API.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public sealed class SettingsController : ControllerBase
{
    private readonly IEndUserReadService _endUserReadService;
    private readonly IZoneAdminReadService _zoneAdminReadService;
    private readonly IEnterpriseAdminReadService _enterpriseAdminReadService;
    private readonly ICrudWriteService _crudWriteService;
    private readonly ICurrentUserService _currentUser;
    private readonly INotificationPreferenceService _notificationPreferences;

    public SettingsController(
        IEndUserReadService endUserReadService,
        IZoneAdminReadService zoneAdminReadService,
        IEnterpriseAdminReadService enterpriseAdminReadService,
        ICrudWriteService crudWriteService,
        ICurrentUserService currentUser,
        INotificationPreferenceService notificationPreferences)
    {
        _endUserReadService = endUserReadService;
        _zoneAdminReadService = zoneAdminReadService;
        _enterpriseAdminReadService = enterpriseAdminReadService;
        _crudWriteService = crudWriteService;
        _currentUser = currentUser;
        _notificationPreferences = notificationPreferences;
    }

    /// <summary>The signed-in user's notification preferences (any role).</summary>
    [HttpGet("notifications")]
    public async Task<IActionResult> GetNotificationPreferences(CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        return Ok(await _notificationPreferences.GetAsync(user.DomainUserId, cancellationToken));
    }

    /// <summary>Updates the signed-in user's notification preferences; omitted fields are unchanged.</summary>
    [AuditOnFailure(AuditActions.Update, "NotificationPreferences")]
    [HttpPut("notifications")]
    public async Task<IActionResult> UpdateNotificationPreferences(
        [FromBody] Application.DTOs.Settings.UpdateNotificationPreferencesRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        return Ok(await _notificationPreferences.UpdateAsync(user.DomainUserId, request, cancellationToken));
    }

    [HttpGet("profile")]
    public async Task<IActionResult> GetProfile(CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var result = await _endUserReadService.GetProfileAsync(user.DomainUserId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "User profile was not found." })
            : Ok(result);
    }

    [AuditOnFailure(AuditActions.Update, "Profile")]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile(
        [FromBody] UpdateProfileRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateProfileAsync(request, actor, cancellationToken);
        return Ok(updated);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [HttpGet("zone")]
    public async Task<IActionResult> GetZoneSettings(
        [FromQuery] int? zoneId = null,
        CancellationToken cancellationToken = default)
    {
        var user = await RequireActiveUserAsync(cancellationToken);
        var effectiveZoneId = zoneId;
        if (user.Role == "ZoneAdmin")
        {
            if (zoneId.HasValue && zoneId.Value != user.ZoneId)
            {
                throw new UnauthorizedAccessException("Zone Admin cannot view settings for another zone.");
            }
            effectiveZoneId = user.ZoneId ?? throw new UnauthorizedAccessException("Zone Admin has no assigned zone.");
        }

        var result = await _zoneAdminReadService.GetZoneSettingsAsync(effectiveZoneId, cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Zone settings were not found." })
            : Ok(result);
    }

    [Authorize(Policy = "ZoneAdminOrEnterprise")]
    [AuditOnFailure(AuditActions.Update, "ZoneSetting")]
    [HttpPut("zone")]
    public async Task<IActionResult> UpdateZoneSettings(
        [FromBody] UpdateZoneSettingRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateZoneSettingsAsync(request, actor, cancellationToken);
        return Ok(updated);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [HttpGet("enterprise")]
    public async Task<IActionResult> GetEnterpriseSettings(CancellationToken cancellationToken = default)
    {
        await RequireActiveUserAsync(cancellationToken);
        var result = await _enterpriseAdminReadService.GetEnterpriseSettingsAsync(cancellationToken);
        return result is null
            ? NotFound(new { status = 404, title = "Not Found", detail = "Enterprise settings were not found." })
            : Ok(result);
    }

    [Authorize(Policy = "EnterpriseOnly")]
    [AuditOnFailure(AuditActions.Update, "EnterpriseSettings")]
    [HttpPut("enterprise")]
    public async Task<IActionResult> UpdateEnterpriseSettings(
        [FromBody] UpdateEnterpriseSettingRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var actor = await RequireActiveUserAsync(cancellationToken);
        var updated = await _crudWriteService.UpdateEnterpriseSettingsAsync(request, actor, cancellationToken);
        return Ok(updated);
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
