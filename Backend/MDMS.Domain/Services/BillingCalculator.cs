namespace MDMS.Domain.Services;

public readonly record struct BillChargeBreakdown(
    decimal UnitsConsumed,
    decimal EnergyCharge,
    decimal FixedCharge,
    decimal ElectricityTax,
    decimal LateFee,
    decimal TotalAmount);

public static class BillingCalculator
{
    public const decimal FixedCharge = 50m;
    public const decimal LateFee = 25m;

    public static BillChargeBreakdown Calculate(
        decimal unitsConsumed,
        bool isLate = false)
    {
        if (unitsConsumed < 0m)
        {
            throw new ArgumentOutOfRangeException(
                nameof(unitsConsumed),
                "Units consumed must be non-negative.");
        }

        var energyCharge =
            Math.Min(unitsConsumed, 100m) * 3.50m +
            Math.Max(Math.Min(unitsConsumed - 100m, 100m), 0m) * 4.80m +
            Math.Max(unitsConsumed - 200m, 0m) * 6.00m;
        var tax = (energyCharge + FixedCharge) * 0.05m;
        var lateFee = isLate ? LateFee : 0m;
        var total = decimal.Round(
            energyCharge + FixedCharge + tax + lateFee,
            2,
            MidpointRounding.AwayFromZero);

        return new BillChargeBreakdown(
            unitsConsumed,
            decimal.Round(energyCharge, 2, MidpointRounding.AwayFromZero),
            FixedCharge,
            decimal.Round(tax, 2, MidpointRounding.AwayFromZero),
            lateFee,
            total);
    }

    public static bool IsOverdue(DateTime dueDate, DateTime today) =>
        today.Date > dueDate.Date;
}
