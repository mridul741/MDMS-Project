namespace MDMS.Application.DTOs.Bills;

public sealed record BillSummaryDto(
    int Id,
    int MeterId,
    string MeterNumber,
    DateTime BillingMonth,
    decimal TotalAmount,
    DateTime DueDate,
    string Status,
    DateTime? PaidOnDate);

public sealed record BillDayDto(
    DateTime Date,
    decimal Reading,
    decimal ConsumptionKwh,
    decimal Cost);

public sealed record BillDetailDto(
    int Id,
    int CustomerId,
    string CustomerName,
    string ZoneName,
    int MeterId,
    string MeterNumber,
    DateTime BillingMonth,
    decimal TotalAmount,
    DateTime DueDate,
    string Status,
    DateTime? PaidOnDate,
    decimal EnergyCharge,
    decimal FixedCharge,
    decimal ElectricityTax,
    decimal LateFee,
    IReadOnlyList<BillDayDto> Days);
