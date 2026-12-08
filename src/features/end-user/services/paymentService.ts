
import type { AxiosInstance } from "axios";
import API from "../../../services/http";
import type {
  PaymentRecord,
} from "../../../shared/contracts/data";

export type PaymentMethod = PaymentRecord["paymentMethod"];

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
  paymentMethod: PaymentMethod,
  api: AxiosInstance = API,
): Promise<PaymentRecord> {
  const response = await api.post<PaymentRecord>("/payments", {
    billId,
    customerId,
    paymentMethod,
  });

  return response.data;
}
