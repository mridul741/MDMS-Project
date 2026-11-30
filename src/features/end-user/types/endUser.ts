export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  billReminders: boolean;
  consumptionAlerts: boolean;
}

export interface EndUserRecord {
  id: string;
  name: string;
  email: string;
  zoneId: string;
  status: "Active" | "Inactive";
  createdAt: string;
  phone?: string;
  address?: string;
  notificationPreferences?: NotificationPreferences;
}

export interface EndUserMeter {
  id: string;
  meterNumber: string;
  endUserId: string;
  zoneId: string;
  type: string;
  status: "Active" | "Inactive";
}

export interface EndUserBill {
  id: string;
  customerId: string;
  meterId: string;
  zoneId: string;
  billingPeriod: string;
  billingStartDate: string;
  billingEndDate: string;
  unitsConsumed: number;
  amount: number;
  dueDate: string;
  paidDate: string | null;
  status: "Paid" | "Pending" | "Overdue";
}

export interface EndUserReading {
  id: string;
  customerId: string;
  meterId: string;
  zoneId: string;
  date: string;
  units: number;
}

export interface EndUserNotification {
  id: string;
  userId: string;
  zoneId: string;
  title: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: string;
}

export interface JsonServerPage<Row> {
  first: number;
  last: number;
  next: number | null;
  pages: number;
  prev: number | null;
  items: number;
  data: Row[];
}
