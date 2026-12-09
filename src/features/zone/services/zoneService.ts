import API from "../../../services/http";
import type { BillDayRecord, HourlyReadingRecord } from "../../../shared/contracts/data";
import {
  getFilteredResource,
  getPagedResource,
} from "../../../shared/services/listQuery";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateWeekDaily,
  aggregateYearMonthly,
  getLatestReadingDate,
} from "../../../shared/utils/readingCharts";
import { getStoredUser } from "../../auth/services/authLogic";
import {
  type ConsumptionPoint,
  type ListQuery,
  type MeterReading,
  type PaginatedResponse,
  type ZoneAlert,
  type ZoneMeter,
  type ZoneSettings,
  type ZoneStats,
  type ZoneUser,
} from "../types/zone";

const getActiveZoneId = () => {
  const zoneId = getStoredUser()?.zoneId;
  if (!zoneId) {
    throw new Error("The signed-in Zone Admin does not have an assigned zone.");
  }
  return zoneId;
};

const getNumericActiveZoneId = () => {
  const zoneId = Number(getActiveZoneId().replace(/\D/g, ""));
  if (!Number.isSafeInteger(zoneId) || zoneId <= 0) {
    throw new Error("The signed-in Zone Admin has an invalid assigned zone.");
  }
  return zoneId;
};

export const getZoneStats = () =>
  Promise.all([
    API.get<Array<{ id: string; name: string; meterCount: number }>>("/zones", {
      params: { id: getActiveZoneId() },
    }),
    API.get<ZoneMeter[]>("/meters", { params: { zoneId: getActiveZoneId() } }),
    API.get<Array<{ id: string; zoneId: string; status: string }>>("/endUsers", {
      params: { zoneId: getActiveZoneId() },
    }),
    API.get<Array<{ id: string; zoneId: string; severity: string; status: string }>>("/alerts", {
      params: { zoneId: getActiveZoneId() },
    }),
    API.get<{
      zoneName: string;
      activeMetersCount: number;
      totalMetersCount: number;
      currentMonthAvgUsageKwh: number;
      overallAvgUsageKwh: number;
      totalRevenue: number;
      pendingAlertsCount: number;
      pendingBillsCount: number;
      pendingAmount: number;
      overdueBillsCount: number;
      overdueAmount: number;
    }>("/dashboard/zone"),
  ]).then(([zoneResponse, meterResponse, userResponse, alertResponse, dashboardResponse]) => {
    const zone = zoneResponse.data[0];
    const meters = meterResponse.data;
    const activeMeters = meters.filter((meter) => meter.status === "Active").length;
    const alerts = alertResponse.data;
    const openAlerts = alerts.filter((alert) => alert.status !== "Resolved");
    const stats: ZoneStats = {
      id: getActiveZoneId(),
      zoneId: getActiveZoneId(),
      name: zone?.name ?? getStoredUser()?.zoneName ?? "Assigned Zone",
      activeMeters,
      totalMeters: meters.length,
      averageUsage: dashboardResponse.data.currentMonthAvgUsageKwh,
      previousAverageUsage: dashboardResponse.data.overallAvgUsageKwh,
      pendingAlerts: openAlerts.length,
      criticalAlerts: openAlerts.filter((alert) => alert.severity === "Critical").length,
      warningAlerts: openAlerts.filter((alert) =>
        ["Warning", "High", "Medium"].includes(alert.severity),
      ).length,
      lowAlerts: openAlerts.filter((alert) => alert.severity === "Low").length,
      resolvedAlerts: alerts.filter((alert) => alert.status === "Resolved").length,
      customerCount: userResponse.data.length,
      totalRevenue: dashboardResponse.data.totalRevenue,
      pendingBillsCount: dashboardResponse.data.pendingBillsCount,
      pendingAmount: dashboardResponse.data.pendingAmount,
      overdueBillsCount: dashboardResponse.data.overdueBillsCount,
      overdueAmount: dashboardResponse.data.overdueAmount,
      outstandingBalance:
        dashboardResponse.data.pendingAmount +
        dashboardResponse.data.overdueAmount,
      connectivity: meters.length
        ? Number(((activeMeters / meters.length) * 100).toFixed(1))
        : 0,
    };

    return { data: [stats] };
  });

export const getConsumption = async (range: "Day" | "Week" | "Month" | "Year") => {
  const zoneId = getActiveZoneId();
  const [hourlyRes, dailyRes] = await Promise.all([
    API.get<HourlyReadingRecord[]>("/hourlyReadings"),
    API.get<BillDayRecord[]>("/billDays"),
  ]);

  const hourly = hourlyRes.data.filter((r) => !zoneId || r.zoneId === zoneId);
  const daily = dailyRes.data.filter((r) => !zoneId || r.zoneId === zoneId);

  const today = new Date().toISOString().slice(0, 10);
  const latestTs = getLatestReadingDate(hourly, daily, today) ?? today;
  const previousDate = new Date(`${latestTs}T00:00:00Z`);
  previousDate.setUTCDate(previousDate.getUTCDate() - (range === "Week" ? 7 : 1));
  const previousTs = previousDate.toISOString().slice(0, 10);

  const aggregate = (date: string) =>
    range === "Day"
      ? aggregateDayHourly(hourly, date, { zoneId })
      : range === "Week"
        ? aggregateWeekDaily(hourly, daily, date, { zoneId })
        : range === "Month"
          ? aggregateMonthWeekly(hourly, daily, date.slice(0, 7), { zoneId })
          : aggregateYearMonthly(hourly, daily, date.slice(0, 4), { zoneId });
  const currentBuckets = aggregate(latestTs);
  const previousBuckets = aggregate(
    range === "Year" ? `${Number(latestTs.slice(0, 4)) - 1}-12-31` :
      range === "Month"
        ? new Date(Date.parse(`${latestTs.slice(0, 7)}-01T00:00:00Z`) - 1)
            .toISOString()
            .slice(0, 10)
        : previousTs,
  );

  const points: ConsumptionPoint[] = currentBuckets.map((bucket, index) => ({
    id: `${range.toLowerCase()}-${index}`,
    zoneId,
    range,
    label: bucket.label,
    date: latestTs,
    usage: Number(bucket.units.toFixed(2)),
    previous: Number((previousBuckets[index]?.units ?? 0).toFixed(2)),
  }));

  return { data: points };
};

export const getMeters = async (query: ListQuery) => {
  const zoneId = getActiveZoneId();
  const apiStatus =
    query.status === "Deactivated" ? "Inactive" : query.status;

  const meterPageRes = await getPagedResource<{
    id: string;
    endUserId: string;
    ownerName: string;
    zoneId: string;
    status: "Active" | "Inactive";
    meterNumber: string;
    type: string;
    address: string;
    installedDate: string;
    lastReading: number;
    lastReadingAt: string | null;
  }>(
    "/meters",
    {
      page: query.page,
      perPage: query.perPage,
      search: query.search,
      filters: apiStatus && apiStatus !== "All" ? { status: apiStatus } : {},
      sort: query.sort ?? "id",
      order: query.order ?? "asc",
    },
    ["id", "meterNumber", "endUserId"],
    { zoneId },
  );

  const paged = meterPageRes.data;
  const mapped: ZoneMeter[] = paged.data.map((meter) => ({
    id: meter.meterNumber || meter.id,
    numericId: meter.id,
    ownerId: meter.endUserId,
    ownerName: meter.ownerName,
    zoneId: meter.zoneId,
    status: meter.status === "Active" ? "Active" : "Deactivated",
    lastReading: Number(meter.lastReading),
    lastReadingAt: meter.lastReadingAt ?? meter.installedDate,
    tariffCategory: meter.type?.toLowerCase().includes("commercial")
      ? "Commercial"
      : meter.type?.toLowerCase().includes("industrial")
        ? "Industrial"
        : "Residential",
    installedAt: meter.installedDate,
    address: meter.address,
  }));

  return {
    data: {
      ...paged,
      data: mapped,
    } as PaginatedResponse<ZoneMeter>,
  };
};

export const getMeter = async (meterId: string) => {
  let numericId = /^\d+$/.test(meterId) ? meterId : "";
  if (!numericId) {
    const meterResponse = await API.get<Array<{
      id: string;
      meterNumber: string;
    }>>("/meters", { params: { zoneId: getActiveZoneId() } });
    const meter = meterResponse.data.find((item) => item.meterNumber === meterId);
    if (!meter) throw new Error(`Meter ${meterId} is not assigned to your zone.`);
    numericId = meter.id;
  }

  const response = await API.get<{
    id: number;
    meterNumber: string;
    ownerId: number;
    ownerName: string;
    zoneId: number;
    zoneName: string;
    address: string;
    status: string;
    installedDate: string;
    tariffCategory: string;
    lastReading: number;
    recentReadings: Array<{ timestamp: string }>;
  }>(`/meters/${encodeURIComponent(numericId)}`);
  const meter = response.data;
  const mapped = {
    id: meter.meterNumber || String(meter.id),
    numericId: String(meter.id),
    ownerId: String(meter.ownerId),
    ownerName: meter.ownerName,
    zoneId: String(meter.zoneId),
    status: meter.status === "Active" ? "Active" : "Deactivated",
    lastReading: Number(meter.lastReading),
    lastReadingAt: meter.recentReadings[0]?.timestamp ?? meter.installedDate,
    installedAt: meter.installedDate,
    tariffCategory: meter.tariffCategory,
    address: meter.address,
  } as ZoneMeter;
  return { data: mapped };
};

export const getMeterReadings = async (meterId: string, page = 1, perPage = 10) => {
  let numericId = /^\d+$/.test(meterId) ? meterId : "";
  if (!numericId) {
    const meterResponse = await API.get<Array<{ id: string; meterNumber: string }>>("/meters", {
      params: { zoneId: getActiveZoneId() },
    });
    numericId = meterResponse.data.find((item) => item.meterNumber === meterId)?.id ?? "";
  }
  if (!numericId) throw new Error(`Meter ${meterId} is not assigned to your zone.`);

  const response = await API.get<{
    meterId: number;
    meterNumber: string;
    readings: Array<{ timestamp: string; readingValue: number; difference: number; notes: string }>;
  }>(`/meters/${encodeURIComponent(numericId)}/readings`);

  const all = response.data.readings.map((reading, index) => ({
    id: `${numericId}-${reading.timestamp}-${index}`,
    meterId: response.data.meterNumber,
    zoneId: getActiveZoneId(),
    date: reading.timestamp.slice(0, 10),
    reading: Number(reading.readingValue),
    consumption: Number(reading.difference),
    note: reading.notes || "Regular reading",
  })) as MeterReading[];
  const start = (page - 1) * perPage;
  const data = all.slice(start, start + perPage);

  return {
    data: {
      data,
      first: data.length ? 1 : 0,
      last: Math.max(1, Math.ceil(all.length / perPage)),
      next: start + perPage < all.length ? page + 1 : null,
      pages: Math.max(1, Math.ceil(all.length / perPage)),
      prev: page > 1 ? page - 1 : null,
      items: all.length,
    } as PaginatedResponse<MeterReading>,
  };
};

export const getUsers = async (query: ListQuery) => {
  const zoneId = getActiveZoneId();
  const apiStatus =
    query.status === "Deactivated" ? "Inactive" : query.status;

  const [userPageRes, meterResponse] = await Promise.all([
    getPagedResource<{
      id: string;
      name: string;
      email: string;
      phone?: string;
      zoneId: string;
      status: string;
      createdAt: string;
    }>(
      "/endUsers",
      {
        page: query.page,
        perPage: query.perPage,
        search: query.search,
        filters: apiStatus && apiStatus !== "All" ? { status: apiStatus } : {},
        sort: query.sort ?? "id",
        order: query.order ?? "asc",
      },
      ["id", "name", "email"],
      { zoneId },
    ),
    API.get<Array<{ id: string; endUserId: string; zoneId: string }>>("/meters", {
      params: { zoneId },
    }),
  ]);

  const meters = meterResponse.data;
  const paged = userPageRes.data;
  const mapped: ZoneUser[] = paged.data.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? "",
    role: "Customer" as const,
    zoneId: user.zoneId,
    status: user.status === "Active" ? "Active" : "Deactivated",
    address: "",
    meterCount: meters.filter((meter) => meter.endUserId === user.id).length,
  }));

  return {
    data: {
      ...paged,
      data: mapped,
    } as PaginatedResponse<ZoneUser>,
  };
};

export const getUser = async (userId: string) => {
  const response = await API.get<{
    id: number;
    name: string;
    email: string;
    phone: string;
    zoneId: number | null;
    zoneName: string;
    status: "Active" | "Inactive";
    meters: Array<unknown>;
  }>(`/customers/${encodeURIComponent(userId)}`);
  const user = response.data;
  return {
    data: {
      id: String(user.id),
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: "Customer",
      zoneId: String(user.zoneId ?? ""),
      zoneName: user.zoneName,
      status: user.status === "Active" ? "Active" : "Deactivated",
      address: "",
      meterCount: user.meters.length,
    } as ZoneUser,
  };
};

export const getUserMeters = async (userId: string) => {
  const response = await API.get<Array<{
    id: string;
    meterNumber: string;
    endUserId: string;
    ownerName: string;
    zoneId: string;
    status: "Active" | "Inactive";
    type: string;
    address: string;
    installedDate: string;
    lastReading: number;
    lastReadingAt: string | null;
  }>>("/meters", {
    params: { zoneId: getActiveZoneId(), endUserId: userId },
  });
  return {
    data: response.data.map((meter) => ({
      id: meter.meterNumber || meter.id,
      ownerId: meter.endUserId,
      ownerName: meter.ownerName,
      zoneId: meter.zoneId,
      status: meter.status === "Active" ? "Active" : "Deactivated",
      lastReading: Number(meter.lastReading),
      lastReadingAt: meter.lastReadingAt ?? meter.installedDate,
      installedAt: meter.installedDate,
      tariffCategory: meter.type?.toLowerCase().includes("commercial")
        ? "Commercial"
        : meter.type?.toLowerCase().includes("industrial")
          ? "Industrial"
          : "Residential",
      address: meter.address,
    }) as ZoneMeter),
  };
};

export const getAlerts = async (query: ListQuery) => {
  const zoneId = getActiveZoneId();
  const apiStatus = query.status === "Pending" ? "Open" : query.status;
  const apiSeverity =
    query.severity === "Low" ? "Info" : query.severity;
  const filters: Record<string, string> = {};
  if (apiStatus && apiStatus !== "All") filters.status = apiStatus;
  if (apiSeverity && apiSeverity !== "All") filters.severity = apiSeverity;

  const response = await getPagedResource<{
    id: string;
    meterId: string;
    meterNumber: string;
    customerName: string;
    zoneId: string;
    title: string;
    description: string;
    severity: string;
    status: string;
    timestamp: string;
  }>(
    "/alerts",
    {
      page: query.page,
      perPage: query.perPage,
      search: query.search,
      filters,
      sort: query.sort ?? "timestamp",
      order: query.order ?? "desc",
    },
    ["id", "meterId", "title"],
    { zoneId },
    );

  const paged = response.data;
  const mapped: ZoneAlert[] = paged.data.map((alert) => ({
    id: alert.id,
    meterId: alert.meterNumber || alert.meterId,
    customerName: alert.customerName,
    zoneId: alert.zoneId,
    type: alert.title,
    description: alert.description,
    severity: (
      alert.severity === "Critical"
        ? "Critical"
        : ["High", "Medium", "Warning"].includes(alert.severity)
          ? "Warning"
          : "Low"
    ) as ZoneAlert["severity"],
    status: (alert.status === "Resolved" ? "Resolved" : "Pending") as ZoneAlert["status"],
    createdAt: alert.timestamp,
  }));

  return {
    data: {
      ...paged,
      data: mapped,
    } as PaginatedResponse<ZoneAlert>,
  };
};

export const getZoneSettings = async () => {
  const zoneId = getNumericActiveZoneId();
  const response = await API.get<{
    zoneId: number;
    zoneName: string;
    highConsumptionThreshold: number;
    lowConsumptionThreshold: number;
    abnormalReadingFrequencyHours: number;
    inactiveMeterDurationDays: number;
    emailEnabled: boolean;
    smsEnabled: boolean;
  }>("/settings/zone", { params: zoneId ? { zoneId } : {} });

  const s = response.data;
  return {
    data: [
      {
        id: String(s.zoneId),
        zoneId: String(s.zoneId),
        highConsumption: Number(s.highConsumptionThreshold),
        lowConsumption: Number(s.lowConsumptionThreshold),
        readingFrequencyMinutes: s.abnormalReadingFrequencyHours * 60,
        inactiveMeterHours: s.inactiveMeterDurationDays * 24,
        notifications: {
          email: s.emailEnabled,
          sms: s.smsEnabled,
          inApp: true,
        },
      } as ZoneSettings,
    ],
  };
};

export const saveZoneSettings = (values: Omit<ZoneSettings, "id" | "zoneId">) => {
  const zoneId = getNumericActiveZoneId();
  return API.put("/settings/zone", {
    zoneId,
    highConsumptionThreshold: values.highConsumption,
    lowConsumptionThreshold: values.lowConsumption,
    abnormalReadingFrequencyHours: Math.max(1, Math.round(values.readingFrequencyMinutes / 60)),
    inactiveMeterDurationDays: Math.max(1, Math.round(values.inactiveMeterHours / 24)),
    emailEnabled: values.notifications.email,
    smsEnabled: values.notifications.sms,
  });
};

export const createMeter = (input: {
  meterNumber: string;
  ownerId: number;
  address: string;
  tariffCategory: string;
}) => {
  const zoneId = getNumericActiveZoneId();
  return API.post("/meters", { ...input, zoneId });
};

export const updateMeter = (
  meterNumericId: string,
  input: { ownerId: number; address: string; tariffCategory: string },
) => {
  const zoneId = getNumericActiveZoneId();
  return API.put(`/meters/${encodeURIComponent(meterNumericId)}`, {
    ...input,
    zoneId,
  });
};

export const updateMeterStatus = (
  meterNumericId: string,
  status: "Active" | "Deactivated",
) =>
  API.patch(`/meters/${encodeURIComponent(meterNumericId)}/status`, {
    status,
  });

export const createCustomer = (input: {
  name: string;
  email: string;
  phone: string;
}) => API.post("/customers", input);

export const updateCustomer = (
  customerId: string,
  input: { name: string; phone: string },
) => API.put(`/customers/${encodeURIComponent(customerId)}`, input);

export const updateCustomerStatus = (
  customerId: string,
  status: "Active" | "Deactivated",
) =>
  API.patch(`/customers/${encodeURIComponent(customerId)}/status`, {
    status,
  });

export const bulkDeactivateMeters = (ids: number[]) =>
  API.post<{
    requestedCount: number;
    succeededCount: number;
    failedCount: number;
    outcomes: Array<{ id: number; identifier: string; success: boolean; message: string }>;
  }>(
    "/meters/bulk-deactivate",
    { ids },
  );

export const previewCsvImport = (kind: "meters" | "customers", file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  return API.post<{
    importJobId: number;
    jobType: string;
    fileName: string;
    totalRows: number;
    validRows: number;
    invalidRows: number;
    rows: Array<{
      rowNumber: number;
      fields: Record<string, string>;
      isValid: boolean;
      errorMessage?: string | null;
    }>;
  }>(`/imports/${kind}/preview`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
};

export const commitCsvImport = (kind: "meters" | "customers", importJobId: number) =>
  API.post<{ importJobId: number; committedCount: number; message: string }>(
    `/imports/${kind}/commit`,
    null,
    { params: { importJobId } },
  );

export const getFilteredMetersForExport = async (query: {
  search?: string;
  status?: string;
}) => {
  const status =
    query.status === "Deactivated" ? "Inactive" : query.status;
  return getFilteredResource<{
    id: string;
    endUserId: string;
    ownerName: string;
    zoneId: string;
    status: "Active" | "Inactive";
    meterNumber: string;
    type: string;
    address: string;
    installedDate: string;
    lastReading: number;
  }>(
    "/meters",
    {
      search: query.search,
      filters: status && status !== "All" ? { status } : {},
      sort: "id",
      order: "asc",
    },
    ["id", "meterNumber", "endUserId"],
    { zoneId: getActiveZoneId() },
  ).then((meters) => meters.map((meter) => ({
    id: meter.meterNumber || meter.id,
    numericId: meter.id,
    ownerId: meter.endUserId,
    ownerName: meter.ownerName,
    zoneId: meter.zoneId,
    status: meter.status === "Active" ? "Active" : "Deactivated",
    lastReading: Number(meter.lastReading),
    lastReadingAt: meter.installedDate,
    installedAt: meter.installedDate,
    tariffCategory: meter.type?.toLowerCase().includes("commercial")
      ? "Commercial"
      : meter.type?.toLowerCase().includes("industrial")
        ? "Industrial"
        : "Residential",
    address: meter.address,
  } as ZoneMeter)));
};

export const getFilteredReportReadings = async (params: {
  from: string;
  to: string;
  meterId: string;
}) => {
  const zoneId = getActiveZoneId();
  const [dailyRes, metersRes] = await Promise.all([
    API.get<BillDayRecord[]>("/billDays"),
    API.get<Array<{ id: string; meterNumber: string; zoneId: string }>>("/meters", {
      params: { zoneId },
    }),
  ]);

  const meterMap = new Map(metersRes.data.map((m) => [m.id, m.meterNumber]));
  const meterByNumber = new Map(metersRes.data.map((m) => [m.meterNumber, m.id]));
  const targetMeterId =
    params.meterId === "All" ? null : meterByNumber.get(params.meterId) ?? params.meterId;

  return dailyRes.data
    .filter((d) => {
      if (zoneId && d.zoneId !== zoneId) return false;
      if (targetMeterId && d.meterId !== targetMeterId) return false;
      if (params.from && d.date < params.from) return false;
      if (params.to && d.date > params.to) return false;
      return true;
    })
    .map((d) => ({
      id: d.id,
      meterId: meterMap.get(d.meterId) ?? d.meterId,
      zoneId: d.zoneId,
      date: d.date,
      reading: Number(d.units),
      consumption: Number(d.units),
      note: "Recorded",
    })) as MeterReading[];
};
