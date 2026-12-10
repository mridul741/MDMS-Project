import API from "../../services/http";
import type { HourlyReadingRecord } from "../contracts/data";
import type { PollContext } from "../utils/poller";
import { incrementalFrom, liveWindowStart, mergeHourly } from "../utils/liveReadings";

export interface ReadingStatus {
  /** Time of the newest reading in scope (UTC ISO), or null if none. */
  latestReadingAt: string | null;
  activeMeters: number;
  /** Active meters that reported within the last 15 minutes. */
  reportingMeters: number;
  serverTimeUtc: string;
}

export interface LiveReadings {
  /** kWh per hour (per meter, or per zone when grouped) from the start of yesterday (UTC). */
  hourly: HourlyReadingRecord[];
  status: ReadingStatus;
  /** Start of the window these buckets cover (ms since epoch). */
  windowStartMs: number;
}

export interface LiveReadingsScope {
  customerId?: string;
  zoneId?: string;
  /** Sum meters per zone (dashboards that only chart zone totals). */
  groupBy?: "zone";
}

/**
 * Fetches hourly consumption + reading status. The first call loads the whole live window
 * (yesterday + today, at most 48 points per series); later calls with `previous` fetch only
 * the current hour and merge it in.
 */
export async function fetchLiveReadings(
  scope: LiveReadingsScope,
  { signal, previous }: PollContext<LiveReadings>,
): Promise<LiveReadings> {
  const nowMs = Date.now();
  const windowStartMs = liveWindowStart(nowMs);
  const incremental = previous !== undefined && previous.windowStartMs === windowStartMs;
  const fromMs = incremental ? incrementalFrom(nowMs, windowStartMs) : windowStartMs;

  const statusParams = { zoneId: scope.zoneId, customerId: scope.customerId };
  const [hourlyResponse, statusResponse] = await Promise.all([
    API.get<HourlyReadingRecord[]>("/hourlyReadings", {
      params: { ...scope, from: new Date(fromMs).toISOString() },
      signal,
    }),
    API.get<ReadingStatus>("/readings/status", { params: statusParams, signal }),
  ]);

  return {
    hourly: incremental
      ? mergeHourly(previous.hourly, hourlyResponse.data, fromMs, windowStartMs)
      : hourlyResponse.data,
    status: statusResponse.data,
    windowStartMs,
  };
}
