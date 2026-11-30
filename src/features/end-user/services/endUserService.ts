import API from "../../../services/http";
import type {
  EndUserBill,
  EndUserMeter,
  EndUserNotification,
  EndUserReading,
  EndUserRecord,
  JsonServerPage,
  NotificationPreferences,
} from "../types/endUser";

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  email: true,
  sms: true,
  billReminders: true,
  consumptionAlerts: true,
};

export const getEndUser = (customerId: string) =>
  API.get<EndUserRecord>(`/endUsers/${encodeURIComponent(customerId)}`);

export const updateEndUser = (
  customerId: string,
  changes: Partial<Pick<EndUserRecord, "name" | "email" | "phone" | "address" | "notificationPreferences">>,
) =>
  API.patch<EndUserRecord>(`/endUsers/${encodeURIComponent(customerId)}`, changes);

export const getEndUserMeters = (customerId: string) =>
  API.get<EndUserMeter[]>("/meters", { params: { endUserId: customerId } });

export const getEndUserZone = (zoneId: string) =>
  API.get<{ id: string; name: string }>(`/zones/${encodeURIComponent(zoneId)}`);

export const getEndUserBills = (
  customerId: string,
  page = 1,
  perPage = 10,
  status = "All",
) =>
  API.get<JsonServerPage<EndUserBill>>("/bills", {
    params: {
      customerId,
      ...(status === "All" ? {} : { status }),
      _page: Math.max(1, page),
      _per_page: Math.max(1, perPage),
      _sort: "-billingPeriod",
    },
  });

export async function getEndUserBill(customerId: string, billId: string) {
  const response = await API.get<EndUserBill>(`/bills/${encodeURIComponent(billId)}`);
  if (response.data.customerId !== customerId) {
    throw new Error("This bill does not belong to the signed-in customer.");
  }
  return response;
}

export async function payEndUserBill(customerId: string, billId: string) {
  const bill = await getEndUserBill(customerId, billId);
  if (bill.data.status === "Paid") {
    throw new Error("This bill has already been paid.");
  }
  return API.patch<EndUserBill>(`/bills/${encodeURIComponent(billId)}`, {
    status: "Paid",
    paidDate: new Date().toISOString().slice(0, 10),
  });
}

export const getEndUserReadings = (customerId: string) =>
  API.get<EndUserReading[]>("/billDays", {
    params: { customerId, _sort: "date" },
  });

export const getEndUserNotifications = (customerId: string) =>
  API.get<EndUserNotification[]>("/notifications", {
    params: { userId: customerId, _sort: "-createdAt" },
  });

export async function setEndUserNotificationRead(
  customerId: string,
  notificationId: string,
  read: boolean,
) {
  const notification = await API.get<EndUserNotification>(
    `/notifications/${encodeURIComponent(notificationId)}`,
  );
  if (notification.data.userId !== customerId) {
    throw new Error("This notification does not belong to the signed-in customer.");
  }
  return API.patch<EndUserNotification>(
    `/notifications/${encodeURIComponent(notificationId)}`,
    { read },
  );
}
