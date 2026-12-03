import API from "../../../services/http";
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
  ]).then(([zoneResponse, meterResponse, userResponse, alertResponse]) => {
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
      connectivity: meters.length
        ? Number(((activeMeters / meters.length) * 100).toFixed(1))
        : 0,
    };

    return { data: [stats] };
  });

export const getConsumption = async (range: "Week" | "Month") => {
  const response = await API.get<Array<{
    id: string;
    zoneId: string;
    daily: number;
    weekly: number;
    monthly: number;
  }>>("/zoneConsumption", { params: { zoneId: getActiveZoneId() } });
  const record = response.data[0];
  const points: ConsumptionPoint[] = range === "Week"
    ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, index) => ({
        id: `week-${index}`,
        zoneId: getActiveZoneId(),
        range,
        label,
        date: `2026-11-${String(18 + index).padStart(2, "0")}`,
        usage: record ? Math.round(record.weekly / 7 * (0.78 + ((index % 4) * 0.11))) : 0,
        previous: record ? Math.round(record.weekly / 7 * (0.72 + ((index % 4) * 0.1))) : 0,
      }))
    : ["Week 1", "Week 2", "Week 3", "Week 4"].map((label, index) => ({
        id: `month-${index}`,
        zoneId: getActiveZoneId(),
        range,
        label,
        date: `2026-11-${String(1 + index * 7).padStart(2, "0")}`,
        usage: record ? Math.round(record.monthly / 4 * (0.92 + ((index % 3) * 0.06))) : 0,
        previous: record ? Math.round(record.monthly / 4 * (0.86 + ((index % 3) * 0.05))) : 0,
      }));
  return { data: points };
};

export const getMeters = async (query: ListQuery) => {
  const [meterResponse, userResponse] = await Promise.all([
    API.get<Array<{
      id: string;
      endUserId: string;
      zoneId: string;
      status: "Active" | "Inactive";
      meterNumber: string;
      type: string;
    }>>("/meters", { params: { zoneId: getActiveZoneId() } }),
    API.get<Array<{ id: string; name: string; zoneId: string }>>("/endUsers", {
      params: { zoneId: getActiveZoneId() },
    }),
  ]);
  const owners = new Map(userResponse.data.map((user) => [user.id, user]));
  const meters = meterResponse.data
    .map((meter) => ({
      id: meter.meterNumber || meter.id,
      ownerId: meter.endUserId,
      ownerName: owners.get(meter.endUserId)?.name ?? meter.endUserId,
      zoneId: meter.zoneId,
      status: meter.status === "Active" ? "Active" : "Deactivated",
      lastReading: 1245 + Number(meter.id.replace(/\D/g, "")) * 13,
      lastReadingAt: "2026-11-24T10:30:00+05:30",
      installedAt: "2025-01-12",
      tariffCategory: "Residential",
      address: "Mangalore, Karnataka",
    }) as ZoneMeter)
    .filter((meter) => {
      if (query.status && query.status !== "All" && meter.status !== query.status) return false;
      if (query.search?.trim()) {
        const search = query.search.trim().toLowerCase();
        return meter.id.toLowerCase().includes(search) ||
          meter.ownerName.toLowerCase().includes(search);
      }
      return true;
    });
  const start = (query.page - 1) * query.perPage;
  const page = meters.slice(start, start + query.perPage);
  return {
    data: {
      data: page,
      first: page.length ? 1 : 0,
      last: Math.max(1, Math.ceil(meters.length / query.perPage)),
      next: start + query.perPage < meters.length ? query.page + 1 : null,
      pages: Math.max(1, Math.ceil(meters.length / query.perPage)),
      prev: query.page > 1 ? query.page - 1 : null,
      items: meters.length,
    } as PaginatedResponse<ZoneMeter>,
  };
};

export const getMeter = async (meterId: string) => {
  const [meterResponse, userResponse] = await Promise.all([
    API.get<Array<{
      id: string;
      meterNumber: string;
      endUserId: string;
      zoneId: string;
      status: "Active" | "Inactive";
    }>>("/meters", { params: { zoneId: getActiveZoneId() } }),
    API.get<Array<{ id: string; name: string }>>("/endUsers", {
      params: { zoneId: getActiveZoneId() },
    }),
  ]);
  const meter = meterResponse.data.find((item) =>
    item.id === meterId || item.meterNumber === meterId,
  );
  if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
  const owner = userResponse.data.find((item) => item.id === meter.endUserId);
  const mapped = {
    id: meter.meterNumber || meter.id,
    ownerId: meter.endUserId,
    ownerName: owner?.name ?? meter.endUserId,
    zoneId: meter.zoneId,
    status: meter.status === "Active" ? "Active" : "Deactivated",
    lastReading: 1245,
    lastReadingAt: "2026-11-24T10:30:00+05:30",
    installedAt: "2025-01-12",
    tariffCategory: "Residential",
    address: "Mangalore, Karnataka",
  } as ZoneMeter;
  return { data: mapped };
};

export const getMeterReadings = (meterId: string, page = 1, perPage = 10) => {
  const readings = Array.from({ length: 7 }, (_, index) => ({
    id: `${meterId}-${24 - index}`,
    meterId,
    zoneId: getActiveZoneId(),
    date: `2026-11-${24 - index}`,
    reading: 1245 - index * 6,
    consumption: 5.2 + index * 0.4,
    note: "Regular reading",
  })) as MeterReading[];
  const start = (page - 1) * perPage;
  const data = readings.slice(start, start + perPage);
  return Promise.resolve({
    data: {
      data,
      first: data.length ? 1 : 0,
      last: Math.max(1, Math.ceil(readings.length / perPage)),
      next: start + perPage < readings.length ? page + 1 : null,
      pages: Math.max(1, Math.ceil(readings.length / perPage)),
      prev: page > 1 ? page - 1 : null,
      items: readings.length,
    } as PaginatedResponse<MeterReading>,
  });
};

export const getUsers = async (query: ListQuery) => {
  const [userResponse, meterResponse] = await Promise.all([
    API.get<Array<{
      id: string;
      name: string;
      email: string;
      zoneId: string;
      status: "Active" | "Inactive";
      createdAt: string;
    }>>("/endUsers", { params: { zoneId: getActiveZoneId() } }),
    API.get<Array<{ id: string; endUserId: string; zoneId: string }>>("/meters", {
      params: { zoneId: getActiveZoneId() },
    }),
  ]);
  const meters = meterResponse.data;
  const users = userResponse.data
    .map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: "",
      role: "Customer" as const,
      zoneId: user.zoneId,
      status: user.status === "Active" ? "Active" : "Deactivated",
      address: "Mangalore, Karnataka",
      meterCount: meters.filter((meter) => meter.endUserId === user.id).length,
    }) as ZoneUser)
    .filter((user) => {
      if (query.status && query.status !== "All" && user.status !== query.status) return false;
      if (query.search?.trim()) {
        const search = query.search.trim().toLowerCase();
        return user.id.toLowerCase().includes(search) ||
          user.name.toLowerCase().includes(search) ||
          user.email.toLowerCase().includes(search);
      }
      return true;
    });
  const start = (query.page - 1) * query.perPage;
  const page = users.slice(start, start + query.perPage);
  return {
    data: {
      data: page,
      first: page.length ? 1 : 0,
      last: Math.max(1, Math.ceil(users.length / query.perPage)),
      next: start + query.perPage < users.length ? query.page + 1 : null,
      pages: Math.max(1, Math.ceil(users.length / query.perPage)),
      prev: query.page > 1 ? query.page - 1 : null,
      items: users.length,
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
  const response = await API.get<Array<{
    id: string;
    meterId: string;
    zoneId: string;
    title: string;
    description: string;
    severity: string;
    status: string;
    timestamp: string;
  }>>("/alerts", { params: { zoneId: getActiveZoneId() } });

  const filtered = response.data.filter((alert) => {
    const mappedStatus = alert.status === "Resolved" ? "Resolved" : "Pending";
    if (query.status && query.status !== "All" && mappedStatus !== query.status) return false;
    if (query.severity && query.severity !== "All") {
      const mappedSeverity =
        alert.severity === "Critical"
          ? "Critical"
          : ["High", "Medium", "Warning"].includes(alert.severity)
            ? "Warning"
            : "Low";
      if (mappedSeverity !== query.severity) return false;
    }
    if (query.search?.trim()) {
      const search = query.search.trim().toLowerCase();
      if (
        !alert.id.toLowerCase().includes(search) &&
        !alert.meterId.toLowerCase().includes(search) &&
        !alert.title.toLowerCase().includes(search)
      ) return false;
    }
    return true;
  });

  const start = (query.page - 1) * query.perPage;
  const page = filtered.slice(start, start + query.perPage).map((alert) => ({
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
      data: page,
      first: page.length ? 1 : 0,
      last: Math.ceil(filtered.length / query.perPage),
      next: start + query.perPage < filtered.length ? query.page + 1 : null,
      pages: Math.max(1, Math.ceil(filtered.length / query.perPage)),
      prev: query.page > 1 ? query.page - 1 : null,
      items: filtered.length,
    } as PaginatedResponse<ZoneAlert>,
  };
};

export const getReportReadings = (query: ListQuery & { from: string; to: string; meterId: string }) =>
  getMeterReadings(query.meterId === "All" ? "MNG1001" : query.meterId, query.page, query.perPage);

export const getZoneSettings = () => Promise.resolve({
  data: [{
    id: getActiveZoneId(),
    zoneId: getActiveZoneId(),
    highConsumption: 300,
    lowConsumption: 10,
    readingFrequencyMinutes: 60,
    inactiveMeterHours: 24,
    notifications: { email: true, sms: false, inApp: true },
  } as ZoneSettings],
});
