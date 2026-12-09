export const ZONE_IDS = {
  MANGALORE: "Z001",
} as const;

export type ZoneId = string;
export type EntityId = string;

export interface ZoneRecord {
  id: ZoneId;
  name: string;
  admin: string;
  location: string;
  pincode: string;
  description: string;
  meterCount: number;
  status: "Active" | "Inactive";
}

export interface EndUserRecord {
  id: EntityId;
  name: string;
  email: string;
  zoneId: ZoneId;
  status: "Active" | "Inactive";
}

export interface ZoneAdminRecord {
  id: EntityId;
  name: string;
  email: string;
  zoneId: ZoneId;
  status: "Active" | "Inactive";
}

export interface MeterRecord {
  id: EntityId;
  meterNumber: string;
  endUserId: EntityId;
  zoneId: ZoneId;
  type: string;
  status: "Active" | "Inactive";
}

export interface BillRecord {
  id: EntityId;
  customerId: EntityId;
  meterId: EntityId;
  zoneId: ZoneId;
  billingPeriod: string;
  billingStartDate: string;
  billingEndDate: string;
  unitsConsumed: number;
  amount: number;
  dueDate: string;
  paidDate: string | null;
  status: "Paid" | "Pending" | "Overdue";
  chargeBreakdown?: {
    energyCharge: number;
    fixedCharge: number;
    electricityTax: number;
    lateFee: number;
    baseAmount: number;
    totalAmount: number;
  };
  days?: Array<{
    date: string;
    reading: number;
    units: number;
    cost: number;
  }>;
}

export interface BillDayRecord {
  id: EntityId;
  customerId: EntityId;
  meterId: EntityId;
  zoneId: ZoneId;
  date: string;
  units: number;
}

export interface HourlyReadingRecord {
  id: EntityId;
  customerId: EntityId;
  meterId: EntityId;
  zoneId: ZoneId;
  timestamp: string;
  units: number;
}
export interface PaymentRecord {
  id: EntityId;
  billId: EntityId;
  customerId: EntityId;
  amount: number;
  paymentMethod: "UPI" | "Card" | "Net Banking" | "Demo (seeded)";
  transactionId: string;
  status: "Success" | "Failed";
  paidAt: string;
}