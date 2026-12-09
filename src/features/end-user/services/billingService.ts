
import API from "../../../services/http";
import { generateMonthlyBillsWithApi } from "./billingServiceCore";

export type { BillGenerationResult } from "./billingServiceCore";

export function generateMonthlyBills(billingPeriod: string) {
  return generateMonthlyBillsWithApi(billingPeriod, API);
}
