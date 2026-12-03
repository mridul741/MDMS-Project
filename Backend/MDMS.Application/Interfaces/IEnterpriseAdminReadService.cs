using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Enterprise;

namespace MDMS.Application.Interfaces;

public interface IEnterpriseAdminReadService
{
    Task<EnterpriseDashboardDto> GetDashboardAsync(CancellationToken ct = default);

    Task<IReadOnlyList<ZoneSummaryDto>> GetZonesAsync(CancellationToken ct = default);

    Task<ZoneDetailDto?> GetZoneByIdAsync(int zoneId, CancellationToken ct = default);

    Task<EnterpriseUsersResponseDto> GetUsersAsync(int? year, CancellationToken ct = default);

    Task<PagedResultDto<AuditLogDto>> GetAuditLogsAsync(
        string? user,
        string? status,
        DateTime? fromDate,
        DateTime? toDate,
        int page,
        int pageSize,
        CancellationToken ct = default);

    Task<EnterpriseSettingDto?> GetEnterpriseSettingsAsync(CancellationToken ct = default);
}
