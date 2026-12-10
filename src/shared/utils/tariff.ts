export interface TariffConfig {
  readonly firstSlabLimit: number;
  readonly secondSlabLimit: number;
  readonly firstSlabRate: number;
  readonly secondSlabRate: number;
  readonly thirdSlabRate: number;
  readonly fixedCharge: number;
  readonly taxRate: number;
  readonly dueDayOfMonth: number;
  readonly lateFee: number;
}

export const TARIFF: TariffConfig = {
  firstSlabLimit: 100,
  secondSlabLimit: 200,
  firstSlabRate: 3.5,
  secondSlabRate: 4.8,
  thirdSlabRate: 6,
  fixedCharge: 50,
  taxRate: 0.05,
  dueDayOfMonth: 12,
  lateFee: 25,
} as const;

export interface BillCalculation {
  unitsConsumed: number;
  firstSlabUnits: number;
  secondSlabUnits: number;
  thirdSlabUnits: number;
  firstSlabCharge: number;
  secondSlabCharge: number;
  thirdSlabCharge: number;
  energyCharge: number;
  fixedCharge: number;
  tax: number;
  lateFee: number;
  totalAmount: number;
}

const roundMoney = (amount: number): number =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

export function calculateBill(
  unitsConsumed: number,
  isLate = false,
  tariff: TariffConfig = TARIFF,
): BillCalculation {
  if (!Number.isFinite(unitsConsumed) || unitsConsumed < 0) {
    throw new Error("Units consumed must be a non-negative number.");
  }

  const firstSlabUnits = Math.min(unitsConsumed, tariff.firstSlabLimit);
  const secondSlabSpan = Math.max(tariff.secondSlabLimit - tariff.firstSlabLimit, 0);
  const secondSlabUnits = Math.min(
    Math.max(unitsConsumed - tariff.firstSlabLimit, 0),
    secondSlabSpan,
  );
  const thirdSlabUnits = Math.max(unitsConsumed - tariff.secondSlabLimit, 0);

  const firstSlabCharge = firstSlabUnits * tariff.firstSlabRate;
  const secondSlabCharge = secondSlabUnits * tariff.secondSlabRate;
  const thirdSlabCharge = thirdSlabUnits * tariff.thirdSlabRate;

  const energyCharge = firstSlabCharge + secondSlabCharge + thirdSlabCharge;
  const fixedCharge = tariff.fixedCharge;
  const unroundedTax = (energyCharge + fixedCharge) * tariff.taxRate;
  const tax = roundMoney(unroundedTax);
  const lateFee = isLate ? tariff.lateFee : 0;

  return {
    unitsConsumed,
    firstSlabUnits,
    secondSlabUnits,
    thirdSlabUnits,
    firstSlabCharge: roundMoney(firstSlabCharge),
    secondSlabCharge: roundMoney(secondSlabCharge),
    thirdSlabCharge: roundMoney(thirdSlabCharge),
    energyCharge: roundMoney(energyCharge),
    fixedCharge: roundMoney(fixedCharge),
    tax,
    lateFee: roundMoney(lateFee),
    totalAmount: roundMoney(energyCharge + fixedCharge + unroundedTax + lateFee),
  };
}
