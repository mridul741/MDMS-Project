import type { BillDayRecord, HourlyReadingRecord } from "../contracts/data";

export type ChartRange = "Day" | "Week" | "Month" | "Year";

export interface ChartPoint {
  label: string;
  key: string;
  units: number;
}

export interface ReadingFilter {
  zoneId?: string;
  customerId?: string;
  meterId?: string;
}

export function getLatestReadingDate(
  hourlyReadings: readonly HourlyReadingRecord[],
  dailyReadings: readonly BillDayRecord[],
  throughDate: string,
): string | null {
  let latestDate: string | null = null;

  for (const date of [
    ...hourlyReadings.map((reading) => reading.timestamp.slice(0, 10)),
    ...dailyReadings.map((reading) => reading.date.slice(0, 10)),
  ]) {
    if (date <= throughDate && (!latestDate || date > latestDate)) {
      latestDate = date;
    }
  }

  return latestDate;
}

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function matchesFilter(
  record: { zoneId: string; customerId: string; meterId: string },
  filter?: ReadingFilter,
): boolean {
  if (!filter) return true;
  if (filter.zoneId && filter.zoneId !== "All" && record.zoneId !== filter.zoneId) {
    return false;
  }
  if (
    filter.customerId &&
    filter.customerId !== "All" &&
    record.customerId !== filter.customerId
  ) {
    return false;
  }
  if (
    filter.meterId &&
    filter.meterId !== "All" &&
    record.meterId !== filter.meterId
  ) {
    return false;
  }
  return true;
}

function roundUnits(value: number): number {
  return Number(value.toFixed(2));
}

/** Today's date (YYYY-MM-DD) in UTC, the zone used by reading timestamps. */
export function todayUtcDate(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function buildDailyTotalsMap(
  hourlyReadings: HourlyReadingRecord[],
  dailyReadings: BillDayRecord[],
  filter?: ReadingFilter,
): Map<string, number> {
  const today = todayUtcDate();
  const dailyMap = new Map<string, number>();
  for (const row of dailyReadings) {
    if (!matchesFilter(row, filter)) continue;
    // Daily records dated in the future are projections, not consumption yet.
    if (row.date > today) continue;
    dailyMap.set(row.date, (dailyMap.get(row.date) ?? 0) + row.units);
  }

  // Hourly readings are kWh per hour. They fill dates missing from dailyReadings and,
  // for today, replace the daily record so charts show live consumption so far.
  const hourlyByDate = new Map<string, number>();
  for (const row of hourlyReadings) {
    if (!matchesFilter(row, filter)) continue;
    const dateKey = row.timestamp.slice(0, 10);
    hourlyByDate.set(dateKey, (hourlyByDate.get(dateKey) ?? 0) + row.units);
  }

  for (const [dateKey, total] of hourlyByDate.entries()) {
    if (!dailyMap.has(dateKey) || dateKey === today) {
      dailyMap.set(dateKey, total);
    }
  }

  return dailyMap;
}

export function aggregateDayHourly(
  hourlyReadings: HourlyReadingRecord[],
  dateStr: string,
  filter?: ReadingFilter,
): ChartPoint[] {
  const buckets = Array.from({ length: 24 }, (_, hour) => {
    const hourKey = String(hour).padStart(2, "0");
    return {
      key: hourKey,
      label: `${hourKey}:00`,
      units: 0,
    };
  });

  for (const reading of hourlyReadings) {
    if (!matchesFilter(reading, filter)) continue;
    if (!reading.timestamp.startsWith(dateStr)) continue;
    const hour = Number(reading.timestamp.slice(11, 13));
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) {
      buckets[hour].units += reading.units;
    }
  }

  return buckets.map((bucket) => ({
    ...bucket,
    units: roundUnits(bucket.units),
  }));
}

export function aggregateWeekDaily(
  hourlyReadings: HourlyReadingRecord[],
  dailyReadings: BillDayRecord[],
  endDateStr: string,
  filter?: ReadingFilter,
): ChartPoint[] {
  const dailyMap = buildDailyTotalsMap(hourlyReadings, dailyReadings, filter);
  const endMs = Date.parse(`${endDateStr}T00:00:00Z`);
  const anchorMs = Number.isNaN(endMs) ? Date.now() : endMs;

  return Array.from({ length: 7 }, (_, idx) => {
    const offset = 6 - idx;
    const date = new Date(anchorMs - offset * 86_400_000);
    const key = date.toISOString().slice(0, 10);
    const label = date.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "2-digit",
      timeZone: "UTC",
    });
    return {
      key,
      label,
      units: roundUnits(dailyMap.get(key) ?? 0),
    };
  });
}

export function aggregateMonthWeekly(
  hourlyReadings: HourlyReadingRecord[],
  dailyReadings: BillDayRecord[],
  yearMonth: string,
  filter?: ReadingFilter,
): ChartPoint[] {
  const dailyMap = buildDailyTotalsMap(hourlyReadings, dailyReadings, filter);
  const buckets = [0, 0, 0, 0, 0];

  for (const [dateStr, units] of dailyMap.entries()) {
    if (!dateStr.startsWith(yearMonth)) continue;
    const dayOfMonth = Number(dateStr.slice(8, 10));
    if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1) continue;
    const weekIndex = Math.min(4, Math.floor((dayOfMonth - 1) / 7));
    buckets[weekIndex] += units;
  }

  return buckets.map((units, idx) => ({
    key: `W${idx + 1}`,
    label: `Week ${idx + 1}`,
    units: roundUnits(units),
  }));
}

export function aggregateYearMonthly(
  hourlyReadings: HourlyReadingRecord[],
  dailyReadings: BillDayRecord[],
  year: string,
  filter?: ReadingFilter,
): ChartPoint[] {
  const dailyMap = buildDailyTotalsMap(hourlyReadings, dailyReadings, filter);
  const buckets = Array.from({ length: 12 }, () => 0);

  for (const [dateStr, units] of dailyMap.entries()) {
    if (!dateStr.startsWith(`${year}-`)) continue;
    const monthIndex = Number(dateStr.slice(5, 7)) - 1;
    if (Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex < 12) {
      buckets[monthIndex] += units;
    }
  }

  return buckets.map((units, idx) => ({
    key: `${year}-${String(idx + 1).padStart(2, "0")}`,
    label: MONTH_LABELS[idx],
    units: roundUnits(units),
  }));
}

export function aggregateUserStatusByYear(
  users: ReadonlyArray<{
    createdAt?: string;
    deactivatedAt?: string | null;
    status?: string;
  }>,
  year: number,
): { active: number; deactivated: number } {
  const yearEnd = `${year}-12-31T23:59:59`;
  let active = 0;
  let deactivated = 0;

  for (const user of users) {
    const createdAt = user.createdAt ?? `${year}-01-01T00:00:00`;
    if (createdAt > yearEnd) continue;

    const deactivatedYear = user.deactivatedAt
      ? Number(user.deactivatedAt.slice(0, 4))
      : null;

    // The API reports "Deactivated"; older JSON data used "Inactive".
    const isDeactivated = user.status === "Inactive" || user.status === "Deactivated";
    if (deactivatedYear !== null && deactivatedYear <= year) {
      deactivated += 1;
    } else if (isDeactivated && deactivatedYear === null) {
      deactivated += 1;
    } else {
      active += 1;
    }
  }

  return { active, deactivated };
}
