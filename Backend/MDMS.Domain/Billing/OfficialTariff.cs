namespace MDMS.Domain.Billing;

public sealed record TariffConfig(
    decimal FirstSlabLimit = 100m,
    decimal SecondSlabLimit = 200m,
    decimal FirstSlabRate = 3.50m,
    decimal SecondSlabRate = 4.80m,
    decimal ThirdSlabRate = 6.00m,
    decimal FixedCharge = 50m,
    decimal TaxRate = 0.05m,
    int DueDayOfMonth = 12,
    decimal LateFee = 25m)
{
    public static TariffConfig Official { get; } = new();
}

public sealed record BillCalculationResult(
    decimal UnitsConsumed,
    decimal FirstSlabUnits,
    decimal SecondSlabUnits,
    decimal ThirdSlabUnits,
    decimal FirstSlabCharge,
    decimal SecondSlabCharge,
    decimal ThirdSlabCharge,
    decimal EnergyCharge,
    decimal FixedCharge,
    decimal TaxAmount,
    decimal LateFee,
    decimal TotalAmount);

public static class BillCalculator
{
    private static decimal RoundMoney(decimal value) =>
        Math.Round(value, 2, MidpointRounding.AwayFromZero);

    public static BillCalculationResult CalculateBill(
        decimal unitsConsumed,
        bool isLate = false,
        TariffConfig? tariff = null)
    {
        if (unitsConsumed < 0m)
            throw new ArgumentOutOfRangeException(nameof(unitsConsumed), "Units consumed must be non-negative.");

        var cfg = tariff ?? TariffConfig.Official;

        var firstSlabUnits = Math.Min(unitsConsumed, cfg.FirstSlabLimit);
        var secondSlabSpan = Math.Max(cfg.SecondSlabLimit - cfg.FirstSlabLimit, 0m);
        var secondSlabUnits = Math.Min(Math.Max(unitsConsumed - cfg.FirstSlabLimit, 0m), secondSlabSpan);
        var thirdSlabUnits = Math.Max(unitsConsumed - cfg.SecondSlabLimit, 0m);

        var firstSlabCharge = firstSlabUnits * cfg.FirstSlabRate;
        var secondSlabCharge = secondSlabUnits * cfg.SecondSlabRate;
        var thirdSlabCharge = thirdSlabUnits * cfg.ThirdSlabRate;

        var energyCharge = firstSlabCharge + secondSlabCharge + thirdSlabCharge;
        var fixedCharge = cfg.FixedCharge;
        var unroundedTax = (energyCharge + fixedCharge) * cfg.TaxRate;
        var lateFee = isLate ? cfg.LateFee : 0m;

        return new BillCalculationResult(
            UnitsConsumed: unitsConsumed,
            FirstSlabUnits: firstSlabUnits,
            SecondSlabUnits: secondSlabUnits,
            ThirdSlabUnits: thirdSlabUnits,
            FirstSlabCharge: RoundMoney(firstSlabCharge),
            SecondSlabCharge: RoundMoney(secondSlabCharge),
            ThirdSlabCharge: RoundMoney(thirdSlabCharge),
            EnergyCharge: RoundMoney(energyCharge),
            FixedCharge: RoundMoney(fixedCharge),
            TaxAmount: RoundMoney(unroundedTax),
            LateFee: RoundMoney(lateFee),
            TotalAmount: RoundMoney(energyCharge + fixedCharge + unroundedTax + lateFee));
    }
}
