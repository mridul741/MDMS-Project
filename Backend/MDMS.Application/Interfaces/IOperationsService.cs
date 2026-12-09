using MDMS.Application.DTOs.Notifications;
using MDMS.Application.DTOs.Operations;
using MDMS.Application.DTOs.Bills;
namespace MDMS.Application.Interfaces;

public interface IOperationsService
{
    Task<CsvImportPreviewDto> PreviewCustomerImportAsync(Stream csvStream, string fileName, CurrentUserContext actor, CancellationToken ct = default);
    Task<CsvImportCommitResultDto> CommitCustomerImportAsync(int importJobId, CurrentUserContext actor, CancellationToken ct = default);

    Task<CsvImportPreviewDto> PreviewMeterImportAsync(Stream csvStream, string fileName, CurrentUserContext actor, CancellationToken ct = default);
    Task<CsvImportCommitResultDto> CommitMeterImportAsync(int importJobId, CurrentUserContext actor, CancellationToken ct = default);

    Task<FileExportResultDto> ExportMetersCsvAsync(int? zoneId, string? search, string? status, CurrentUserContext actor, CancellationToken ct = default);
    Task<FileExportResultDto> ExportCustomersCsvAsync(int? zoneId, string? search, string? status, CurrentUserContext actor, CancellationToken ct = default);
    Task<FileExportResultDto> ExportAuditLogsCsvAsync(string? user, string? status, DateTime? fromDate, DateTime? toDate, CurrentUserContext actor, CancellationToken ct = default);

    Task<BulkDeactivateResponseDto> BulkDeactivateMetersAsync(BulkDeactivateRequestDto request, CurrentUserContext actor, CancellationToken ct = default);
    Task<BulkDeactivateResponseDto> BulkDeactivateCustomersAsync(BulkDeactivateRequestDto request, CurrentUserContext actor, CancellationToken ct = default);

    Task<FileExportResultDto> GenerateBillPdfAsync(int billId, CurrentUserContext actor, CancellationToken ct = default);
    Task<ConsumptionReportDto> GetConsumptionReportAsync(int? zoneId, int? meterId, string range, DateTime? startDate, DateTime? endDate, CurrentUserContext actor, CancellationToken ct = default);
    Task<FileExportResultDto> GenerateAuditLogsPdfAsync(string? user, string? status, DateTime? fromDate, DateTime? toDate, CurrentUserContext actor, CancellationToken ct = default);

    Task<IReadOnlyList<ZoneMapMarkerDto>> GetZoneMapMarkersAsync(CurrentUserContext actor, CancellationToken ct = default);
    Task<NotificationsFeedDto> GetNotificationFeedAsync(int userId, bool unreadOnly, CancellationToken ct = default);
    Task MarkNotificationReadAsync(int notificationId, int userId, CancellationToken ct = default);
    Task<int> MarkAllNotificationsReadAsync(int userId, CancellationToken ct = default);
    Task<GenerateBillsResultDto> GenerateMonthlyBillsAsync(
    DateTime billingMonth,
    CurrentUserContext actor,
    CancellationToken ct = default);
}
