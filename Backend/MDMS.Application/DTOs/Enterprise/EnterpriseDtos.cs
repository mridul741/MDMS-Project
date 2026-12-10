using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Zone;

namespace MDMS.Application.DTOs.Enterprise;

public sealed record EnterpriseDashboardDto(
    int TotalZones,
    int TotalMeters,
    int CriticalAlertsCount,
    IReadOnlyList<ChartPointDto> AvgConsumptionPerZone,
    IReadOnlyList<AlertDto> RecentCriticalAlerts);

public sealed record ZoneSummaryDto(
    int Id,
    string Code,
    string Name,
    string Location,
    string Pincode,
    string Description,
    int? AssignedAdminId,
    string AssignedAdminName,
    int TotalMeters,
    string Status);

public sealed record EnterpriseUserItemDto(
    int Id,
    string Name,
    string Email,
    string Role,
    int? ZoneId,
    string ZoneName,
    string Status);

public sealed record ZoneDetailDto(
    ZoneSummaryDto Summary,
    IReadOnlyList<MeterListItemDto> Meters,
    IReadOnlyList<EnterpriseUserItemDto> Users);

public sealed record EnterpriseUsersResponseDto(
    IReadOnlyList<EnterpriseUserItemDto> Admins,
    IReadOnlyList<EnterpriseUserItemDto> Consumers,
    int ActiveCount,
    int DeactivatedCount,
    int SelectedYear);

public sealed record AuditLogDto(
    int Id,
    string LogCode,
    DateTime Timestamp,
    int? UserId,
    string UserName,
    string Action,
    string Resource,
    string Status);

public sealed record EnterpriseSettingDto(
    int DataRetentionDays,
    int AutoLogoutMinutes,
    int AuditLogRetentionDays,
    string TimeZone,
    string DefaultLanguage,
    string Currency,
    bool DefaultEmailNotifications,
    bool DefaultSmsNotifications,
    string DateFormat = "DD MMM YYYY");
