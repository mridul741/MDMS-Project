using MDMS.Application.DTOs.Common;

namespace MDMS.Application.DTOs.EndUser;

public sealed record EndUserDashboardDto(
    int CustomerId,
    string CustomerName,
    DateTime TodayDateUtc,
    string ZoneName,
    DateTime LastSyncedUtc,
    int SourceMeterId,
    string SourceMeterNumber,
    decimal CurrentConsumptionKwh,
    decimal CurrentMonthBillAmount,
    DateTime? CurrentMonthDueDate,
    decimal OutstandingBalance,
    decimal? LastPaymentAmount,
    DateTime? LastPaymentDate,
    IReadOnlyList<ChartPointDto> DaySeries,
    IReadOnlyList<ChartPointDto> WeekSeries,
    IReadOnlyList<ChartPointDto> MonthSeries,
    IReadOnlyList<ChartPointDto> YearSeries);
