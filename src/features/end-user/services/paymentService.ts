
import type { AxiosInstance } from "axios";
import API from "../../../services/http";
import type {
  PaymentRecord,
} from "../../../shared/contracts/data";
import { createPaymentProcessor } from "./paymentFlow";

const processPaymentWithApi = createPaymentProcessor(API);

export async function getCustomerPayments(
  customerId: string,
  api: AxiosInstance = API,
): Promise<PaymentRecord[]> {
  const response = await api.get<PaymentRecord[]>("/payments", {
    params: { customerId },
  });

  return response.data;
}

export async function processPayment(
  billId: string,
  customerId: string,
): Promise<PaymentRecord> {
  return processPaymentWithApi(billId, customerId);
}
