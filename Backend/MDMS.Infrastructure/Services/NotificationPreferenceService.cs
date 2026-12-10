using MDMS.Application.DTOs.Settings;
using MDMS.Application.Interfaces;
using MDMS.Domain.Entities;
using MDMS.Domain.Services;
using MDMS.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace MDMS.Infrastructure.Services;

public sealed class NotificationPreferenceService : INotificationPreferenceService
{
    private readonly MdmsDbContext _db;

    public NotificationPreferenceService(MdmsDbContext db)
    {
        _db = db;
    }

    public async Task<NotificationPreferencesDto> GetAsync(int userId, CancellationToken ct = default)
    {
        var preference = await _db.UserNotificationPreferences
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.UserId == userId, ct);
        return ToDto(preference ?? new UserNotificationPreference());
    }

    public async Task<NotificationPreferencesDto> UpdateAsync(
        int userId,
        UpdateNotificationPreferencesRequestDto request,
        CancellationToken ct = default)
    {
        var user = await _db.Users
            .Include(u => u.NotificationPreference)
            .FirstOrDefaultAsync(u => u.Id == userId, ct)
            ?? throw new KeyNotFoundException("User profile was not found.");

        var preference = user.NotificationPreference ??= new UserNotificationPreference { UserId = user.Id };
        preference.EmailEnabled = request.EmailEnabled ?? preference.EmailEnabled;
        preference.SmsEnabled = request.SmsEnabled ?? preference.SmsEnabled;
        preference.InAppEnabled = request.InAppEnabled ?? preference.InAppEnabled;
        preference.AlertNotificationsEnabled = request.AlertNotificationsEnabled ?? preference.AlertNotificationsEnabled;

        _db.AuditLogs.Add(new AuditEntry(
            AuditActions.Update,
            "NotificationPreferences",
            user.Email,
            $"Notification preferences: email {On(preference.EmailEnabled)}, SMS {On(preference.SmsEnabled)}, " +
            $"in-app {On(preference.InAppEnabled)}, alerts {On(preference.AlertNotificationsEnabled)}",
            ActorId: user.Id,
            ActorName: user.Name,
            ActorRole: user.Role.ToString(),
            Metadata: new Dictionary<string, object?>
            {
                ["email"] = preference.EmailEnabled,
                ["sms"] = preference.SmsEnabled,
                ["inApp"] = preference.InAppEnabled,
                ["alerts"] = preference.AlertNotificationsEnabled
            }).ToEntity(DateTime.UtcNow));

        await _db.SaveChangesAsync(ct);
        return ToDto(preference);
    }

    private static string On(bool value) => value ? "on" : "off";

    private static NotificationPreferencesDto ToDto(UserNotificationPreference p) =>
        new(p.EmailEnabled, p.SmsEnabled, p.InAppEnabled, p.AlertNotificationsEnabled);
}
