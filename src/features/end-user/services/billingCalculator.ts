
export const TARIFF = {
  firstSlabLimit: 100,
  secondSlabLimit: 200,
  firstSlabRate: 3.5,
  secondSlabRate: 4.8,
  thirdSlabRate: 6,
  fixedCharge: 50,
  taxRate: 0.05,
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
): BillCalculation {
  if (!Number.isFinite(unitsConsumed) || unitsConsumed < 0) {
    throw new Error("Units consumed must be a non-negative number.");
  }

  const firstSlabUnits = Math.min(unitsConsumed, 100);
  const secondSlabUnits = Math.min(
    Math.max(unitsConsumed - 100, 0),
    100,
  );
  const thirdSlabUnits = Math.max(unitsConsumed - 200, 0);

  const firstSlabCharge = firstSlabUnits * TARIFF.firstSlabRate;
  const secondSlabCharge = secondSlabUnits * TARIFF.secondSlabRate;
  const thirdSlabCharge = thirdSlabUnits * TARIFF.thirdSlabRate;

  const energyCharge =
    firstSlabCharge + secondSlabCharge + thirdSlabCharge;

  const fixedCharge = TARIFF.fixedCharge;
  const unroundedTax =
    (energyCharge + fixedCharge) * TARIFF.taxRate;
  const tax = roundMoney(unroundedTax);
  const lateFee = isLate ? TARIFF.lateFee : 0;

  return {
    unitsConsumed,
    firstSlabUnits,
    secondSlabUnits,
    thirdSlabUnits,
    firstSlabCharge: roundMoney(firstSlabCharge),
    secondSlabCharge: roundMoney(secondSlabCharge),
    thirdSlabCharge: roundMoney(thirdSlabCharge),
    energyCharge: roundMoney(energyCharge),
    fixedCharge,
    tax,
    lateFee,
    totalAmount: roundMoney(
      energyCharge + fixedCharge + unroundedTax + lateFee,
    ),
  };
}
