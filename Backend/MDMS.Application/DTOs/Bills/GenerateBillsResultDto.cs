namespace MDMS.Application.DTOs.Bills;

public sealed record GenerateBillsResultDto(
    DateTime BillingMonth,
    int CreatedCount,
    int SkippedCount,
    IReadOnlyList<string> Messages);