import type { HourlyReadingRecord } from "../contracts/data";

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Re-fetch the hour that started this long before "now" too, so readings uploaded just
 * after an hour boundary still land in the previous hour's bucket.
 */
export const LATE_READING_MARGIN_MS = 5 * 60_000;

/** Live charts need yesterday (for Day comparisons) and today: start of yesterday, UTC. */
export function liveWindowStart(nowMs: number = Date.now()): number {
  const startOfToday = Math.floor(nowMs / DAY_MS) * DAY_MS;
  return startOfToday - DAY_MS;
}

export function startOfHour(ms: number): number {
  return Math.floor(ms / HOUR_MS) * HOUR_MS;
}

/** Where an incremental poll starts: the current hour (or the previous one, near the boundary). */
export function incrementalFrom(nowMs: number, windowStartMs: number): number {
  return Math.max(windowStartMs, startOfHour(nowMs - LATE_READING_MARGIN_MS));
}

/**
 * Replaces every bucket at or after `fromMs` with the freshly fetched ones and drops buckets
 * that slid out of the window. Result is sorted by time, then id.
 */
export function mergeHourly(
  previous: readonly HourlyReadingRecord[],
  fresh: readonly HourlyReadingRecord[],
  fromMs: number,
  windowStartMs: number,
): HourlyReadingRecord[] {
  const kept = previous.filter((row) => {
    const ts = Date.parse(row.timestamp);
    return ts >= windowStartMs && ts < fromMs;
  });
  return [...kept, ...fresh].sort((a, b) => {
    const diff = Date.parse(a.timestamp) - Date.parse(b.timestamp);
    return diff !== 0 ? diff : String(a.id).localeCompare(String(b.id));
  });
}
