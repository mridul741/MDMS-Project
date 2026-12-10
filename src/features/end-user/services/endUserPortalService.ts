import API from "../../../services/http";
import type {
  BillDayRecord,
  BillRecord,
  EndUserRecord,
  HourlyReadingRecord,
  MeterRecord,
  ZoneRecord,
} from "../../../shared/contracts/data";
import {
  getPagedResource,
  type JsonServerPage,
  type ListQuery,
} from "../../../shared/services/listQuery";

export interface EndUserProfileRecord extends EndUserRecord {
  phone?: string;
  address?: string;
  passwordHash?: string;
  createdAt?: string;
  deactivatedAt?: string | null;
  notificationPreferences?: {
    email: boolean;
    sms: boolean;
    billReminders: boolean;
    consumptionAlerts: boolean;
  };
}

export interface UserNotificationRecord {
  id: string;
  userId: string;
  role?: string;
  zoneId: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
}

export const getEndUserProfile = (userId: string) =>
  API.get<EndUserProfileRecord>(`/endUsers/${encodeURIComponent(userId)}`);

export const updateEndUserProfile = (
  userId: string,
  patch: Partial<EndUserProfileRecord>,
) =>
  API.patch<EndUserProfileRecord>(
    `/endUsers/${encodeURIComponent(userId)}`,
    patch,
  );

export const getCustomerMeters = (customerId: string) =>
  API.get<MeterRecord[]>("/meters", { params: { endUserId: customerId } });

export const getZoneById = (zoneId: string) =>
  API.get<ZoneRecord>(`/zones/${encodeURIComponent(zoneId)}`);

export const getCustomerBills = (customerId: string) =>
  API.get<BillRecord[]>("/bills", {
    params: { customerId, _sort: "-billingPeriod" },
  });

export const getCustomerBillsPage = (
  customerId: string,
  query: ListQuery,
) =>
  getPagedResource<BillRecord>(
    "/bills",
    query,
    ["id", "billingPeriod", "meterId"],
    { customerId },
  );

export const getBillById = (billId: string) =>
  API.get<BillRecord>(`/bills/${encodeURIComponent(billId)}`);

export const getCustomerDailyReadings = (customerId: string) =>
  API.get<BillDayRecord[]>("/billDays", {
    params: { customerId, _sort: "date" },
  });

export const getCustomerHourlyReadings = (customerId: string) =>
  API.get<HourlyReadingRecord[]>("/hourlyReadings", {
    params: { customerId, _sort: "timestamp" },
  });

export const getUserNotifications = async (userId: string) => {
  const response = await API.get<
    | UserNotificationRecord[]
    | {
        items?: Array<{
          id: number | string;
          category?: string;
          type?: string;
          title: string;
          message: string;
          isRead?: boolean;
          read?: boolean;
          timestamp?: string;
          createdAt?: string;
        }>;
      }
  >("/notifications", {
    params: { userId },
  });

  const rawItems = Array.isArray(response.data)
    ? response.data
    : response.data?.items ?? [];

  const normalized: UserNotificationRecord[] = rawItems.map((item) => ({
    id: String(item.id),
    userId,
    zoneId: "",
    title: item.title,
    message: item.message,
    type:
      ("type" in item ? item.type : undefined) ??
      ("category" in item ? item.category : undefined) ??
      "System",
    read:
      ("read" in item ? item.read : undefined) ??
      ("isRead" in item ? item.isRead : undefined) ??
      false,
    createdAt:
      ("createdAt" in item ? item.createdAt : undefined) ??
      ("timestamp" in item ? item.timestamp : undefined) ??
      new Date().toISOString(),
  }));

  return { ...response, data: normalized };
};

/** An alert on one of the customer's meters (read-only; no operator notes). */
export interface MeterAlertRecord {
  id: string;
  meterNumber: string;
  rule: string | null;
  title: string;
  description: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  status: "Open" | "Acknowledged" | "Resolved";
  createdAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
}

/** Alerts raised on the signed-in customer's own meters, most urgent first. */
export const getMyMeterAlerts = async ({ signal }: { signal?: AbortSignal } = {}) =>
  (await API.get<MeterAlertRecord[]>("/my/alerts", { params: { limit: 50 }, signal })).data;

export const markNotificationRead = (notificationId: string) =>
  API.patch<UserNotificationRecord>(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
  );

export type { JsonServerPage };
