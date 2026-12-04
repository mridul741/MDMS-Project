using MDMS.Application.DTOs.Bills;
using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.EndUser;
using MDMS.Application.DTOs.Meters;
using MDMS.Application.DTOs.Notifications;
using MDMS.Application.DTOs.Settings;

namespace MDMS.Application.Interfaces;

public interface IEndUserReadService
{
    Task<EndUserDashboardDto?> GetDashboardAsync(int? customerId, CancellationToken ct = default);

    Task<PagedResultDto<BillSummaryDto>> GetBillsAsync(
        int? customerId,
        string? status,
        int page,
        int pageSize,
        string? search = null,
        string? sortBy = null,
        string? sortDir = null,
        CancellationToken ct = default);

    Task<BillDetailDto?> GetBillByIdAsync(int billId, CancellationToken ct = default);

    Task<MeterReadingsResponseDto?> GetMeterReadingsAsync(
        int meterId,
        string range,
        DateTime? startDate,
        DateTime? endDate,
        CancellationToken ct = default);

    Task<IReadOnlyList<NotificationDto>> GetNotificationsAsync(
        int? userId,
        bool unreadOnly,
        CancellationToken ct = default);

    Task<UserProfileDto?> GetProfileAsync(int? userId, CancellationToken ct = default);
}
