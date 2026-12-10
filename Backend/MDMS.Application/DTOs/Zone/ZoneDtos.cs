using MDMS.Application.DTOs.Common;
using MDMS.Application.DTOs.Meters;

namespace MDMS.Application.DTOs.Zone;

public sealed record ZoneDashboardDto(
    int ZoneId,
    string ZoneName,
    int ActiveMetersCount,
    int TotalMetersCount,
    decimal CurrentMonthAvgUsageKwh,
    decimal OverallAvgUsageKwh,
    int PendingAlertsCount,
    decimal TotalRevenue,
    int PendingBillsCount,
    decimal PendingAmount,
    int OverdueBillsCount,
    decimal OverdueAmount,
    IReadOnlyList<ChartPointDto> WeekSeries,
    IReadOnlyList<ChartPointDto> MonthSeries);

public sealed record MeterListItemDto(
    int Id,
    string MeterNumber,
    int OwnerId,
    string OwnerName,
    int ZoneId,
    string ZoneName,
    string Status,
    decimal LastReading,
    string TariffCategory);

public sealed record MetersListResponseDto(
    PagedResultDto<MeterListItemDto> Meters,
    IReadOnlyList<ChartPointDto> ConsumptionByZone);

public sealed record MeterDetailDto(
    int Id,
    string MeterNumber,
    int OwnerId,
    string OwnerName,
    int ZoneId,
    string ZoneName,
    string Address,
    string Status,
    DateTime InstalledDate,
    string TariffCategory,
    decimal LastReading,
    IReadOnlyList<ChartPointDto> UsageSeries,
    IReadOnlyList<MeterReadingRowDto> RecentReadings);

public sealed record CustomerListItemDto(
    int Id,
    string Name,
    string Email,
    string Phone,
    int MeterCount,
    string Status);

public sealed record CustomerDetailDto(
    int Id,
    string Name,
    string Email,
    string Phone,
    int? ZoneId,
    string ZoneName,
    string Status,
    IReadOnlyList<MeterListItemDto> Meters);

public sealed record AlertDto(
    int Id,
    int ZoneId,
    string ZoneName,
    int? MeterId,
    string? MeterNumber,
    string Title,
    string Message,
    string Type,
    string Severity,
    string Status,
    DateTime Timestamp,
    string? Rule,
    int? CustomerId,
    decimal? Value,
    decimal? Threshold,
    DateTime? AcknowledgedAt,
    string? AcknowledgedBy,
    DateTime? ResolvedAt,
    string? ResolvedBy);

public sealed record ZoneSettingDto(
    int ZoneId,
    string ZoneName,
    decimal HighConsumptionThreshold,
    decimal LowConsumptionThreshold,
    int AbnormalReadingFrequencyHours,
    int InactiveMeterDurationDays,
    bool EmailEnabled,
    bool SmsEnabled);
