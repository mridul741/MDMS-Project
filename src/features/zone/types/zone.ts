export type RecordStatus = "Active" | "Deactivated";
export type AlertSeverity = "Critical" | "High" | "Medium" | "Low";
export type AlertStatus = "Open" | "Acknowledged" | "Resolved";
export type AlertRule =
  | "HIGH_CONSUMPTION"
  | "LOW_CONSUMPTION"
  | "ABNORMAL_FREQUENCY"
  | "INACTIVE_METER";
export type ConsumptionRange = "Day" | "Week" | "Month" | "Year";

export interface ZoneUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "Zone Admin" | "Customer";
  zoneId: string;
  zoneName?: string;
  status: RecordStatus;
  address: string;
  meterCount: number;
}

export interface MeterReading {
  id: string;
  meterId: string;
  zoneId: string;
  date: string;
  reading: number;
  consumption: number;
  note: string;
}

export interface ZoneMeter {
  id: string;
  numericId?: string;
  ownerId: string;
  ownerName: string;
  zoneId: string;
  status: RecordStatus;
  lastReading: number;
  lastReadingAt: string;
  installedAt: string;
  tariffCategory: "Residential" | "Commercial" | "Industrial";
  address: string;
}

export interface ZoneAlertNote {
  author: string;
  text: string;
  createdAt: string;
}

export interface ZoneAlert {
  id: string;
  /** Meter number when known (used for display and meter links), else the numeric id. */
  meterId: string;
  meterNumber: string;
  customerId: string;
  customerName: string;
  zoneId: string;
  /** Automatic rule code, or null for manually created alerts. */
  rule: AlertRule | null;
  /** Alert title, e.g. "High consumption". */
  type: string;
  description: string;
  severity: AlertSeverity;
  status: AlertStatus;
  value: number | null;
  threshold: number | null;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  notes: ZoneAlertNote[];
}

/** Alert roll-up counts (unresolved = open + acknowledged; critical = unresolved critical). */
export interface AlertSummary {
  open: number;
  acknowledged: number;
  resolved: number;
  unresolved: number;
  critical: number;
  byZone: Array<{ zoneId: number; open: number; acknowledged: number; critical: number }>;
}

export interface ConsumptionPoint {
  id: string;
  zoneId: string;
  range: ConsumptionRange;
  label: string;
  date: string;
  usage: number;
  previous: number;
}

export interface ZoneSettings {
  id: string;
  zoneId: string;
  highConsumption: number;
  lowConsumption: number;
  readingFrequencyMinutes: number;
  inactiveMeterHours: number;
  notifications: {
    email: boolean;
    sms: boolean;
    inApp: boolean;
  };
}

export interface ZoneStats {
  id: string;
  zoneId: string;
  name: string;
  activeMeters: number;
  totalMeters: number;
  averageUsage: number;
  previousAverageUsage: number;
  pendingAlerts: number;
  criticalAlerts: number;
  warningAlerts: number;
  lowAlerts: number;
  resolvedAlerts: number;
  customerCount: number;
  connectivity: number;
  totalRevenue: number;
  pendingBillsCount: number;
  pendingAmount: number;
  overdueBillsCount: number;
  overdueAmount: number;
  outstandingBalance: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  first: number;
  last: number;
  next: number | null;
  pages: number;
  prev: number | null;
  items: number;
}

export interface ListQuery {
  page: number;
  perPage: number;
  search?: string;
  status?: string;
  severity?: string;
  /** Alerts only: rule code filter. */
  rule?: string;
  /** Alerts only: meter number or id filter. */
  meter?: string;
  sort?: string;
  order?: "asc" | "desc";
}
