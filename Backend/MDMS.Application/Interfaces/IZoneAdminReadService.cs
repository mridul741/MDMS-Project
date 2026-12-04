using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Zone;

namespace MDMS.Application.Interfaces;

public interface IZoneAdminReadService
{
    Task<ZoneDashboardDto?> GetDashboardAsync(int? zoneId, CancellationToken ct = default);

    Task<MetersListResponseDto> GetMetersAsync(
        string? scope,
        int? zoneId,
        string? search,
        string? status,
        int page,
        int pageSize,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default);

    Task<MeterDetailDto?> GetMeterByIdAsync(int meterId, CancellationToken ct = default);

    Task<PagedResultDto<CustomerListItemDto>> GetCustomersAsync(
        int? zoneId,
        string? search,
        int page,
        int pageSize,
        string? status = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default);

    Task<CustomerDetailDto?> GetCustomerByIdAsync(int customerId, CancellationToken ct = default);

    Task<PagedResultDto<AlertDto>> GetAlertsAsync(
        string? scope,
        int? zoneId,
        string? severity,
        string? status,
        int page,
        int pageSize,
        string? search = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default);

    Task<ZoneSettingDto?> GetZoneSettingsAsync(int? zoneId, CancellationToken ct = default);
}
