import API from "../../../services/http";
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

type JsonServerPage<Row> = PaginatedResponse<Row>;

interface RawMeter {
  id: string;
  meterNumber: string;
  endUserId: string;
  zoneId: string;
  status: "Active" | "Inactive";
  type: string;
}

interface RawUser {
  id: string;
  name: string;
  email: string;
  zoneId: string;
  status: "Active" | "Inactive";
  createdAt: string;
  phone?: string;
  address?: string;
}

interface RawAlert {
  id: string;
  meterId: string;
  zoneId: string;
  title: string;
  description: string;
  severity: ZoneAlert["severity"];
  status: ZoneAlert["status"];
  timestamp: string;
}

interface RawDailyReading {
  id: string;
  meterId: string;
  zoneId: string;
  date: string;
  units: number;
}

interface RawHourlyReading {
  id: string;
  meterId: string;
  zoneId: string;
  timestamp: string;
  units: number;
}

type WhereClause = Record<string, unknown>;

const zoneParams = { zoneId: ZONE_ID };

function listParams(query: ListQuery, where: WhereClause, sort: string) {
  return {
    _page: Math.max(1, query.page),
    _per_page: Math.max(1, query.perPage),
    _sort: sort,
    _where: JSON.stringify(where),
  };
}

function pagedResponse<Row, Mapped>(
  response: JsonServerPage<Row>,
  map: (record: Row) => Mapped,
): PaginatedResponse<Mapped> {
  return { ...response, data: response.data.map(map) };
}

function addSearch(where: WhereClause, search: string | undefined, fields: string[]) {
  const value = search?.trim();
  if (value) {
    where.or = fields.map((field) => ({ [field]: { contains: value } }));
  }
}

function statusFilter(status: string | undefined) {
  if (status === "Active" || status === "Inactive") return status;
  if (status === "Deactivated") return "Inactive";
  return undefined;
}

function readingWhere(from?: string, to?: string, meterId?: string): WhereClause {
  return {
    zoneId: { eq: ZONE_ID },
    ...(meterId && meterId !== "All" ? { meterId: { eq: meterId } } : {}),
    ...(from || to
      ? { date: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } }
      : {}),
  };
}

function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function dayDifference(start: string, end: string) {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000,
  );
}

async function getRawMeters() {
  const response = await API.get<RawMeter[]>("/meters", {
    params: { ...zoneParams, _sort: "id" },
  });
  return response.data;
}

async function getRawUsers() {
  const response = await API.get<RawUser[]>("/endUsers", {
    params: { ...zoneParams, _sort: "id" },
  });
  return response.data;
}

async function getReadingRows(from?: string, to?: string, meterId?: string) {
  const dailyWhere = readingWhere(from, to, meterId);
  const hourlyWhere: WhereClause = {
    zoneId: { eq: ZONE_ID },
    ...(meterId && meterId !== "All" ? { meterId: { eq: meterId } } : {}),
    ...(from || to
      ? {
          timestamp: {
            ...(from ? { gte: `${from}T00:00:00` } : {}),
            ...(to ? { lte: `${to}T23:59:59` } : {}),
          },
        }
      : {}),
  };
  const [dailyResponse, hourlyResponse] = await Promise.all([
    API.get<RawDailyReading[]>("/billDays", {
      params: { _where: JSON.stringify(dailyWhere), _sort: "-date" },
    }),
    API.get<RawHourlyReading[]>("/hourlyReadings", {
      params: { _where: JSON.stringify(hourlyWhere), _sort: "-timestamp" },
    }),
  ]);

  const dailyRows: MeterReading[] = dailyResponse.data.map((reading) => ({
    id: reading.id,
    meterId: reading.meterId,
    zoneId: reading.zoneId,
    date: reading.date,
    consumption: reading.units,
    source: "Daily",
  }));
  const dailyDates = new Set(dailyRows.map((reading) => `${reading.meterId}:${reading.date}`));
  const hourlyTotals = new Map<string, { zoneId: string; units: number }>();
  for (const reading of hourlyResponse.data) {
    const date = reading.timestamp.slice(0, 10);
    const key = `${reading.meterId}:${date}`;
    if (dailyDates.has(key)) continue;
    const current = hourlyTotals.get(key);
    hourlyTotals.set(key, {
      zoneId: reading.zoneId,
      units: (current?.units ?? 0) + reading.units,
    });
  }

  const hourlyRows: MeterReading[] = [...hourlyTotals.entries()].map(([key, total]) => {
    const separator = key.indexOf(":");
    const meterIdFromKey = key.slice(0, separator);
    const date = key.slice(separator + 1);
    return {
      id: `hourly-${meterIdFromKey}-${date}`,
      meterId: meterIdFromKey,
      zoneId: total.zoneId,
      date,
      consumption: total.units,
      source: "Hourly total",
    };
  });

  return [...dailyRows, ...hourlyRows].sort((a, b) =>
    b.date.localeCompare(a.date) || a.meterId.localeCompare(b.meterId),
  );
}

function pageOf<T>(records: T[], page: number, perPage: number): PaginatedResponse<T> {
  const pages = Math.max(1, Math.ceil(records.length / perPage));
  const data = records.slice((page - 1) * perPage, page * perPage);
  return {
    data,
    first: records.length ? 1 : 0,
    last: pages,
    next: page < pages ? page + 1 : null,
    pages,
    prev: page > 1 && page <= pages ? page - 1 : null,
    items: records.length,
  };
}

function latestReadingsByMeter(readings: MeterReading[]) {
  const latest = new Map<string, MeterReading>();
  for (const reading of readings) {
    const current = latest.get(reading.meterId);
    if (!current || reading.date > current.date) latest.set(reading.meterId, reading);
  }
  return latest;
}

function mapMeter(
  meter: RawMeter,
  owners: Map<string, RawUser>,
  latest: Map<string, MeterReading>,
): ZoneMeter {
  const reading = latest.get(meter.id);
  return {
    id: meter.id,
    meterNumber: meter.meterNumber,
    meterType: meter.type,
    ownerId: meter.endUserId,
    ownerName: owners.get(meter.endUserId)?.name ?? meter.endUserId,
    zoneId: meter.zoneId,
    status: meter.status === "Active" ? "Active" : "Deactivated",
    latestConsumption: reading?.consumption ?? null,
    latestReadingDate: reading?.date ?? null,
  };
}

export const getZoneStats = async () => {
  const [zonesResponse, meters, users, alerts, readings] = await Promise.all([
    API.get<Array<{ id: string; name: string }>>("/zones", { params: { id: ZONE_ID } }),
    getRawMeters(),
    getRawUsers(),
    API.get<RawAlert[]>("/alerts", {
      params: { ...zoneParams, _sort: "-timestamp" },
    }),
    getReadingRows(),
  ]);
  const zone = zonesResponse.data[0];
  if (!zone) throw new Error(`Zone ${ZONE_ID} was not found.`);

  const dailyTotals = new Map<string, number>();
  for (const reading of readings) {
    dailyTotals.set(reading.date, (dailyTotals.get(reading.date) ?? 0) + reading.consumption);
  }
  const daily = [...dailyTotals.entries()]
    .map(([date, usage]) => ({ date, usage }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestDate = daily.at(-1)?.date;
  const currentStart = latestDate ? shiftDate(latestDate, -29) : null;
  const previousEnd = currentStart ? shiftDate(currentStart, -1) : null;
  const previousStart = previousEnd ? shiftDate(previousEnd, -29) : null;
  const currentUsage = daily.filter((item) => currentStart && item.date >= currentStart);
  const previousUsage = daily.filter(
    (item) => previousStart && previousEnd && item.date >= previousStart && item.date <= previousEnd,
  );
  const readingMeterCount = new Set(
    readings
      .filter((reading) => currentStart && reading.date >= currentStart)
      .map((reading) => reading.meterId),
  ).size;
  const average = (records: typeof daily) =>
    records.length ? records.reduce((sum, item) => sum + item.usage, 0) / records.length : 0;
  const unresolved = alerts.data.filter((alert) => alert.status !== "Resolved");
  const activeMeters = meters.filter((meter) => meter.status === "Active").length;
  const stats: ZoneStats = {
    id: ZONE_ID,
    zoneId: ZONE_ID,
    name: zone.name,
    latestReadingDate: daily.at(-1)?.date ?? null,
    readingMeterCount,
    activeMeters,
    totalMeters: meters.length,
    averageUsage: Number(average(currentUsage).toFixed(1)),
    previousAverageUsage: Number(average(previousUsage).toFixed(1)),
    pendingAlerts: unresolved.length,
    criticalAlerts: unresolved.filter((alert) => alert.severity === "Critical").length,
    warningAlerts: unresolved.filter((alert) =>
      ["Warning", "High", "Medium"].includes(alert.severity),
    ).length,
    lowAlerts: unresolved.filter((alert) => alert.severity === "Low").length,
    resolvedAlerts: alerts.data.filter((alert) => alert.status === "Resolved").length,
    customerCount: users.length,
    connectivity: meters.length
      ? Number(((activeMeters / meters.length) * 100).toFixed(1))
      : 0,
  };
  return { data: [stats] };
};

export const getConsumption = async (range: "Week" | "Month") => {
  const readings = await getReadingRows();
  const totals = new Map<string, number>();
  for (const reading of readings) {
    totals.set(reading.date, (totals.get(reading.date) ?? 0) + reading.consumption);
  }
  const daily = [...totals.entries()]
    .map(([date, usage]) => ({ date, usage }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestDate = daily.at(-1)?.date;
  if (!latestDate) return { data: [] as ConsumptionPoint[] };

  if (range === "Week") {
    const currentStart = shiftDate(latestDate, -6);
    const previousStart = shiftDate(currentStart, -7);
    const previousEnd = shiftDate(currentStart, -1);
    const currentDays = daily.filter((item) => item.date >= currentStart && item.date <= latestDate);
    const previous = new Map(
      daily
        .filter((item) => item.date >= previousStart && item.date <= previousEnd)
        .map((item) => [item.date, item.usage]),
    );
    return {
      data: currentDays.map((item, index) => {
        const day = new Date(`${item.date}T00:00:00Z`).toLocaleDateString("en-US", {
          weekday: "short",
          timeZone: "UTC",
        });
        return {
          id: `week-${item.date}`,
          zoneId: ZONE_ID,
          range,
          label: day || `Day ${index + 1}`,
          date: item.date,
          usage: item.usage,
          previous: previous.get(shiftDate(item.date, -7)),
        };
      }),
    };
  }

  const currentStart = shiftDate(latestDate, -29);
  const previousStart = shiftDate(currentStart, -30);
  const previousEnd = shiftDate(currentStart, -1);
  const groups = new Map<number, number>();
  const previousGroups = new Map<number, number>();
  for (const item of daily) {
    const currentOffset = dayDifference(currentStart, item.date);
    if (currentOffset >= 0 && currentOffset < 30) {
      const index = Math.floor(currentOffset / 7);
      groups.set(index, (groups.get(index) ?? 0) + item.usage);
    }
    if (item.date >= previousStart && item.date <= previousEnd) {
      const index = Math.floor(dayDifference(previousStart, item.date) / 7);
      previousGroups.set(index, (previousGroups.get(index) ?? 0) + item.usage);
    }
  }
  const data: ConsumptionPoint[] = [...groups.entries()]
    .sort(([left], [right]) => left - right)
    .map(([index, usage]) => ({
      id: `month-${index + 1}`,
      zoneId: ZONE_ID,
      range,
      label: `Week ${index + 1}`,
      date: shiftDate(currentStart, index * 7),
      usage,
      previous: previousGroups.get(index),
    }));
  return { data };
};

export const getMeters = async (query: ListQuery) => {
  const [users, readings] = await Promise.all([getRawUsers(), getReadingRows()]);
  const owners = new Map(users.map((user) => [user.id, user]));
  const where: WhereClause = { zoneId: { eq: ZONE_ID } };
  const recordStatus = statusFilter(query.status);
  if (recordStatus) where.status = { eq: recordStatus };
  const search = query.search?.trim();
  if (search) {
    const matchingOwnerIds = users
      .filter((user) =>
        user.id.toLowerCase().includes(search.toLowerCase()) ||
        user.name.toLowerCase().includes(search.toLowerCase()),
      )
      .map((user) => user.id);
    where.or = [
      { id: { contains: search } },
      { meterNumber: { contains: search } },
      ...matchingOwnerIds.map((id) => ({ endUserId: { eq: id } })),
    ];
  }
  const response = await API.get<JsonServerPage<RawMeter>>("/meters", {
    params: listParams(query, where, "id"),
  });
  const latest = latestReadingsByMeter(readings);
  return {
    data: pagedResponse(response.data, (meter) => mapMeter(meter, owners, latest)),
  };
};

export const getMeter = async (meterId: string) => {
  const [meters, users, readings] = await Promise.all([
    getRawMeters(),
    getRawUsers(),
    getReadingRows(),
  ]);
  const meter = meters.find((item) => item.id === meterId || item.meterNumber === meterId);
  if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
  const owners = new Map(users.map((user) => [user.id, user]));
  return { data: mapMeter(meter, owners, latestReadingsByMeter(readings)) };
};

export const getMeterReadings = async (
  meterId: string,
  page = 1,
  perPage = 10,
  from?: string,
  to?: string,
) => {
  const meters = await getRawMeters();
  const meter = meters.find((item) => item.id === meterId || item.meterNumber === meterId);
  if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
  const readings = await getReadingRows(from, to, meter.id);
  return { data: pageOf(readings, page, perPage), chartData: readings };
};

export const getUsers = async (query: ListQuery) => {
  const meters = await getRawMeters();
  const where: WhereClause = { zoneId: { eq: ZONE_ID } };
  const recordStatus = statusFilter(query.status);
  if (recordStatus) where.status = { eq: recordStatus };
  addSearch(where, query.search, ["id", "name", "email"]);
  const response = await API.get<JsonServerPage<RawUser>>("/endUsers", {
    params: listParams(query, where, "id"),
  });
  const meterCounts = new Map<string, number>();
  for (const meter of meters) {
    meterCounts.set(meter.endUserId, (meterCounts.get(meter.endUserId) ?? 0) + 1);
  }
  return {
    data: pagedResponse(response.data, (user): ZoneUser => ({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone ?? "",
      role: "Customer",
      zoneId: user.zoneId,
      status: user.status === "Active" ? "Active" : "Deactivated",
      address: user.address ?? "",
      meterCount: meterCounts.get(user.id) ?? 0,
    })),
  };
};

export const getUser = async (userId: string) => {
  const [users, meters] = await Promise.all([getRawUsers(), getRawMeters()]);
  const user = users.find((item) => item.id === userId);
  if (!user) throw new Error(`Customer ${userId} is not assigned to Mangalore Zone.`);
  return {
    data: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone ?? "",
      role: "Customer",
      zoneId: user.zoneId,
      status: user.status === "Active" ? "Active" : "Deactivated",
      address: user.address ?? "",
      meterCount: meters.filter((meter) => meter.endUserId === user.id).length,
    } as ZoneUser,
  };
};

export const getUserMeters = async (userId: string) => {
  const [users, meters, readings] = await Promise.all([
    getRawUsers(),
    API.get<RawMeter[]>("/meters", {
      params: { ...zoneParams, endUserId: userId, _sort: "id" },
    }).then((response) => response.data),
    getReadingRows(undefined, undefined, undefined),
  ]);
  const owner = users.find((user) => user.id === userId);
  if (!owner) throw new Error(`Customer ${userId} is not assigned to Mangalore Zone.`);
  const ownerMap = new Map([[owner.id, owner]]);
  const latest = latestReadingsByMeter(readings);
  return { data: meters.map((meter) => mapMeter(meter, ownerMap, latest)) };
};

export const getAlerts = async (query: ListQuery) => {
  const [meters, users] = await Promise.all([getRawMeters(), getRawUsers()]);
  const meterById = new Map(meters.map((meter) => [meter.id, meter]));
  const userById = new Map(users.map((user) => [user.id, user]));
  const where: WhereClause = { zoneId: { eq: ZONE_ID } };
  if (query.status && query.status !== "All") where.status = { eq: query.status };
  if (query.severity && query.severity !== "All") where.severity = { eq: query.severity };
  const search = query.search?.trim();
  if (search) {
    const matchingMeterIds = meters
      .filter((meter) => {
        const ownerName = userById.get(meter.endUserId)?.name ?? "";
        return meter.id.toLowerCase().includes(search.toLowerCase()) ||
          meter.meterNumber.toLowerCase().includes(search.toLowerCase()) ||
          ownerName.toLowerCase().includes(search.toLowerCase());
      })
      .map((meter) => meter.id);
    where.or = [
      { id: { contains: search } },
      { meterId: { contains: search } },
      { title: { contains: search } },
      { description: { contains: search } },
      ...matchingMeterIds.map((id) => ({ meterId: { eq: id } })),
    ];
  }
  const response = await API.get<JsonServerPage<RawAlert>>("/alerts", {
    params: listParams(query, where, "-timestamp"),
  });
  return {
    data: pagedResponse(response.data, (alert): ZoneAlert => {
      const meter = meterById.get(alert.meterId);
      return {
        id: alert.id,
        meterId: alert.meterId,
        customerName: meter ? userById.get(meter.endUserId)?.name ?? "" : "",
        zoneId: alert.zoneId,
        type: alert.title,
        description: alert.description,
        severity: alert.severity,
        status: alert.status,
        createdAt: alert.timestamp,
      };
    }),
  };
};

export const getReportReadings = async (
  query: ListQuery & { from: string; to: string; meterId: string },
) => {
  const readings = await getReadingRows(query.from, query.to, query.meterId);
  return {
    data: pageOf(readings, query.page, query.perPage),
    chartData: readings,
    totalConsumption: readings.reduce((total, reading) => total + reading.consumption, 0),
  };
};

export const getLatestReadingDate = async () => {
  const readings = await getReadingRows();
  return { data: readings[0]?.date ?? null };
};

export const getZoneSettings = async () => {
  const response = await API.get<ZoneSettings[]>("/zoneSettings", {
    params: { ...zoneParams },
  });
  if (!response.data[0]) throw new Error(`Settings for zone ${ZONE_ID} were not found.`);
  return { data: response.data };
};

export const saveZoneSettings = async (
  settings: Omit<ZoneSettings, "id" | "zoneId">,
) => {
  const response = await API.patch<ZoneSettings>(`/zoneSettings/${ZONE_ID}`, settings);
  return { data: response.data };
};

export interface MeterChanges {
  meterNumber: string;
  ownerId: string;
  meterType: string;
}

export const saveMeter = async (changes: MeterChanges, meterId?: string) => {
  const [zoneMeters, allMeters, users] = await Promise.all([
    getRawMeters(),
    API.get<RawMeter[]>("/meters", { params: { _sort: "id" } }).then((response) => response.data),
    getRawUsers(),
  ]);
  const owner = users.find((user) => user.id === changes.ownerId);
  if (!owner) throw new Error(`Customer ${changes.ownerId} is not assigned to Mangalore Zone.`);

  if (meterId) {
    const meter = zoneMeters.find((item) => item.id === meterId);
    if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
    const response = await API.patch<RawMeter>(`/meters/${meter.id}`, {
      type: changes.meterType,
    });
    return { data: response.data };
  }

  if (allMeters.some((meter) => meter.meterNumber === changes.meterNumber)) {
    throw new Error(`Meter number ${changes.meterNumber} is already in use.`);
  }
  const nextId = allMeters.reduce((max, meter) => {
    const number = Number(meter.id.replace(/\D/g, ""));
    return Number.isFinite(number) ? Math.max(max, number) : max;
  }, 0) + 1;
  const newMeter: RawMeter = {
    id: `M${String(nextId).padStart(3, "0")}`,
    meterNumber: changes.meterNumber,
    endUserId: changes.ownerId,
    zoneId: ZONE_ID,
    type: changes.meterType,
    status: "Active",
  };
  const response = await API.post<RawMeter>("/meters", newMeter);
  try {
    await API.patch(`/zones/${ZONE_ID}`, { meterCount: zoneMeters.length + 1 });
  } catch (cause) {
    try {
      await API.delete(`/meters/${newMeter.id}`);
    } catch (rollbackCause) {
      console.error("Unable to roll back meter creation after zone count update failed.", rollbackCause);
      throw new Error("The meter record was created, but the zone count update and rollback both failed.", {
        cause: rollbackCause,
      });
    }
    throw new Error("Unable to update the zone meter count after adding the meter.", { cause });
  }
  return { data: response.data };
};

export const updateMeterStatus = async (meterId: string, active: boolean) => {
  const meters = await getRawMeters();
  const meter = meters.find((item) => item.id === meterId);
  if (!meter) throw new Error(`Meter ${meterId} is not assigned to Mangalore Zone.`);
  const response = await API.patch<RawMeter>(`/meters/${meter.id}`, {
    status: active ? "Active" : "Inactive",
  });
  return { data: response.data };
};
