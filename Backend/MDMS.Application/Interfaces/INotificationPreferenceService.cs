using MDMS.Application.DTOs.Settings;

namespace MDMS.Application.Interfaces;

public interface INotificationPreferenceService
{
    /// <summary>The user's preferences (defaults if none were saved yet).</summary>
    Task<NotificationPreferencesDto> GetAsync(int userId, CancellationToken ct = default);

    /// <summary>Saves the given fields (others unchanged) and writes an audit entry.</summary>
    Task<NotificationPreferencesDto> UpdateAsync(
        int userId,
        UpdateNotificationPreferencesRequestDto request,
        CancellationToken ct = default);
}
