import type { AxiosInstance } from "axios";
import type {
  BillDayRecord,
  BillRecord,
  MeterRecord,
} from "../../../shared/contracts/data";
import { calculateBill } from "./billingCalculator.ts";

export interface BillGenerationResult {
  created: BillRecord[];
  skipped: number;
}

const formatDate = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

export async function generateMonthlyBillsWithApi(
  billingPeriod: string,
  api: AxiosInstance,
): Promise<BillGenerationResult> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billingPeriod)) {
    throw new Error("Billing period must use YYYY-MM format.");
  }

  const [billsResponse, readingsResponse, metersResponse] =
    await Promise.all([
      api.get<BillRecord[]>("/bills"),
      api.get<BillDayRecord[]>("/billDays"),
      api.get<MeterRecord[]>("/meters"),
    ]);

  const existingBills = billsResponse.data;
  const readings = readingsResponse.data;
  const meters = metersResponse.data;

  const [year, month] = billingPeriod.split("-").map(Number);
  const startDate = `${billingPeriod}-01`;
  const endDate = formatDate(new Date(year, month, 0));
  const dueDate = formatDate(new Date(year, month, 12));
  const today = formatDate(new Date());

  const existingBillKeys = new Set(
    existingBills.map(
      (bill) =>
        `${bill.customerId}|${bill.meterId}|${bill.billingPeriod}`,
    ),
  );
  const created: BillRecord[] = [];
  let skipped = 0;
  let nextBillNumber =
    existingBills.reduce((highest, bill) => {
      const match = bill.id.match(/^BILL(\d+)$/);
      return Math.max(highest, match ? Number(match[1]) : 0);
    }, 0) + 1;

  for (const meter of meters) {
    if (meter.status !== "Active") {
      continue;
    }

    const billKey =
      `${meter.endUserId}|${meter.id}|${billingPeriod}`;

    if (existingBillKeys.has(billKey)) {
      skipped++;
      continue;
    }

    const meterReadings = readings.filter(
      (reading) =>
        reading.customerId === meter.endUserId &&
        reading.meterId === meter.id &&
        reading.zoneId === meter.zoneId &&
        reading.date >= startDate &&
        reading.date <= endDate,
    );

    if (meterReadings.length === 0) {
      skipped++;
      continue;
    }

    const unitsConsumed =
      Math.round(
        meterReadings.reduce(
          (total, reading) => total + reading.units,
          0,
        ) * 100,
      ) / 100;
    const isLate = today > dueDate;
    const calculation = calculateBill(unitsConsumed, isLate);
    const bill: BillRecord = {
      id: `BILL${String(nextBillNumber).padStart(5, "0")}`,
      customerId: meter.endUserId,
      meterId: meter.id,
      zoneId: meter.zoneId,
      billingPeriod,
      billingStartDate: startDate,
      billingEndDate: endDate,
      unitsConsumed,
      amount: calculation.totalAmount,
      dueDate,
      paidDate: null,
      status: isLate ? "Overdue" : "Pending",
    };

    const response = await api.post<BillRecord>("/bills", bill);
    created.push(response.data);
    existingBillKeys.add(billKey);
    nextBillNumber++;
  }

  return { created, skipped };
}
