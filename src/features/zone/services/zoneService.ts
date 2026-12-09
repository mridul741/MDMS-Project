import API from "../../../services/http";
import type { BillDayRecord, HourlyReadingRecord } from "../../../shared/contracts/data";
import { getPagedResource } from "../../../shared/services/listQuery";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateWeekDaily,
  aggregateYearMonthly,
} from "../../../shared/utils/readingCharts";
import { getStoredUser } from "../../auth/services/authLogic";
import {
  ZONE_ID,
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

const getActiveZoneId = () => getStoredUser()?.zoneId ?? ZONE_ID;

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
      totalRevenue: number;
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
      name: zone?.name ?? "Mangalore",
      activeMeters,
      totalMeters: meters.length,
      averageUsage: 185,
      previousAverageUsage: 194,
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

  const latestTs =
    hourly[hourly.length - 1]?.timestamp.slice(0, 10) ??
    daily[daily.length - 1]?.date ??
    new Date().toISOString().slice(0, 10);

  const buckets =
    range === "Day"
      ? aggregateDayHourly(hourly, latestTs, { zoneId })
      : range === "Week"
        ? aggregateWeekDaily(hourly, daily, latestTs, { zoneId })
        : range === "Month"
          ? aggregateMonthWeekly(hourly, daily, latestTs.slice(0, 7), { zoneId })
          : aggregateYearMonthly(hourly, daily, latestTs.slice(0, 4), { zoneId });

  const points: ConsumptionPoint[] = buckets.map((bucket, index) => ({
    id: `${range.toLowerCase()}-${index}`,
    zoneId,
    range,
    label: bucket.label,
    date: latestTs,
    usage: Number(bucket.units.toFixed(2)),
    previous: Number((bucket.units * 0.92).toFixed(2)),
  }));

  return { data: points };
};

export const getMeters = async (query: ListQuery) => {
  const zoneId = getActiveZoneId();
  const apiStatus =
    query.status === "Deactivated" ? "Inactive" : query.status;

  const [meterPageRes, userResponse] = await Promise.all([
    getPagedResource<{
      id: string;
      endUserId: string;
      zoneId: string;
      status: "Active" | "Inactive";
      meterNumber: string;
      type: string;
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
    ),
    API.get<Array<{ id: string; name: string; zoneId: string }>>("/endUsers", {
      params: { zoneId },
    }),
  ]);

  const owners = new Map(userResponse.data.map((user) => [user.id, user]));
  const paged = meterPageRes.data;
  const mapped: ZoneMeter[] = paged.data.map((meter) => ({
    id: meter.meterNumber || meter.id,
    numericId: meter.id,
    ownerId: meter.endUserId,
    ownerName: owners.get(meter.endUserId)?.name ?? meter.endUserId,
    zoneId: meter.zoneId,
    status: meter.status === "Active" ? "Active" : "Deactivated",
    lastReading: 1245 + Number(meter.id.replace(/\D/g, "")) * 13,
    lastReadingAt: "2026-11-24T10:30:00+05:30",
    installedAt: "2025-01-12",
    tariffCategory: meter.type?.toLowerCase().includes("commercial")
      ? "Commercial"
      : meter.type?.toLowerCase().includes("industrial")
        ? "Industrial"
        : "Residential",
    address: "Assigned Zone",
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
    if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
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
    status: "Active" | "Inactive";
    installedDate: string;
    tariffCategory: string;
    lastReading: number;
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
    lastReadingAt: new Date().toISOString(),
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
  if (!numericId) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);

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
      status: "Active" | "Inactive";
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
    address: "Assigned Zone",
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
  const response = await API.get<Array<{
    id: string;
    name: string;
    email: string;
    zoneId: string;
    status: "Active" | "Inactive";
  }>>("/endUsers", { params: { zoneId: getActiveZoneId() } });
  const user = response.data.find((item) => item.id === userId);
  if (!user) {
    throw new Error(`Customer ${userId} is not assigned to Mangalore Zone.`);
  }
  return {
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: "",
      role: "Customer",
      zoneId: user.zoneId,
      status: user.status === "Active" ? "Active" : "Deactivated",
      address: "Mangalore, Karnataka",
      meterCount: 0,
    } as ZoneUser,
  };
};

export const getUserMeters = async (userId: string) => {
  const response = await API.get<Array<{
    id: string;
    meterNumber: string;
    endUserId: string;
    zoneId: string;
    status: "Active" | "Inactive";
  }>>("/meters", {
    params: { zoneId: getActiveZoneId(), endUserId: userId },
  });
  return {
    data: response.data.map((meter) => ({
      id: meter.meterNumber || meter.id,
      ownerId: meter.endUserId,
      ownerName: "",
      zoneId: meter.zoneId,
      status: meter.status === "Active" ? "Active" : "Deactivated",
      lastReading: 1245,
      lastReadingAt: "2026-11-24T10:30:00+05:30",
      installedAt: "2025-01-12",
      tariffCategory: "Residential",
      address: "Mangalore, Karnataka",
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
    meterId: alert.meterId,
    customerName: "",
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

export const getReportReadings = async (
  query: ListQuery & { from: string; to: string; meterId: string },
) => {
  const rows = await getFilteredReportReadings({
    from: query.from,
    to: query.to,
    meterId: query.meterId,
  });
  const start = (query.page - 1) * query.perPage;
  const data = rows.slice(start, start + query.perPage);

  return {
    data: {
      data,
      first: data.length ? 1 : 0,
      last: Math.max(1, Math.ceil(rows.length / query.perPage)),
      next: start + query.perPage < rows.length ? query.page + 1 : null,
      pages: Math.max(1, Math.ceil(rows.length / query.perPage)),
      prev: query.page > 1 ? query.page - 1 : null,
      items: rows.length,
    } as PaginatedResponse<MeterReading>,
  };
};

export const getZoneSettings = async () => {
  const zoneId = Number(getActiveZoneId().replace(/\D/g, "")) || undefined;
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
  const zoneId = Number(getActiveZoneId().replace(/\D/g, "")) || undefined;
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
  const zoneId = Number(getActiveZoneId().replace(/\D/g, "")) || undefined;
  return API.post("/meters", { ...input, zoneId });
};

export const updateMeter = (
  meterNumericId: string,
  input: { ownerId: number; address: string; tariffCategory: string },
) => {
  const zoneId = Number(getActiveZoneId().replace(/\D/g, "")) || 1;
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
  API.post<{ requestedCount: number; succeededCount: number; failedCount: number }>(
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
  const res = await getMeters({
    page: 1,
    perPage: 1000,
    search: query.search,
    status: query.status,
  });
  return res.data.data;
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
