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

export const getUserNotifications = (userId: string) =>
  API.get<UserNotificationRecord[]>("/notifications", {
    params: { userId, _sort: "-createdAt" },
  });

export const markNotificationRead = (notificationId: string) =>
  API.patch<UserNotificationRecord>(
    `/notifications/${encodeURIComponent(notificationId)}`,
    { read: true },
  );

export type { JsonServerPage };
