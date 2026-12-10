import { useEnterpriseLocale } from "../hooks/useEnterpriseLocale";
import { formatAge, formatDateTime } from "../utils/dateTimeFormat";
import "./shared-components.css";

/** Readings older than this (relative to the last sync) are flagged as stale. */
const STALE_AFTER_MS = 15 * 60_000;

export interface LiveSyncIndicatorProps {
  /** When the last successful poll finished. */
  lastSyncedAt: Date | null;
  /** Error from the latest poll; the page keeps showing its last good data. */
  error: Error | null;
  /** Newest reading time in scope (UTC ISO), if known. */
  latestReadingAt?: string | null;
  className?: string;
}

/**
 * Compact "Last synced: <time>" pill for live dashboards. Times use the Enterprise
 * time zone and locale. Turns amber (without hiding data) when polling fails.
 */
export function LiveSyncIndicator({
  lastSyncedAt,
  error,
  latestReadingAt,
  className = "",
}: LiveSyncIndicatorProps) {
  const display = useEnterpriseLocale();
  const latestMs = latestReadingAt ? Date.parse(latestReadingAt) : NaN;
  const stale =
    lastSyncedAt !== null &&
    Number.isFinite(latestMs) &&
    lastSyncedAt.getTime() - latestMs > STALE_AFTER_MS;
  const tone = error ? "error" : !lastSyncedAt ? "pending" : stale ? "stale" : "live";

  return (
    <div className={`mdms-live-sync mdms-live-sync-${tone} ${className}`.trim()}>
      <i className="mdms-live-sync-dot" aria-hidden="true" />
      {lastSyncedAt ? (
        <span>
          Last synced:{" "}
          <time dateTime={lastSyncedAt.toISOString()}>{formatDateTime(lastSyncedAt, display)}</time>
        </span>
      ) : (
        <span>{error ? "Live readings unavailable" : "Connecting to live readings…"}</span>
      )}
      {!error && lastSyncedAt && Number.isFinite(latestMs) && (
        <span className="mdms-live-sync-detail">
          · {stale ? "no new readings since" : "latest reading"} {formatAge(latestMs, lastSyncedAt)}
        </span>
      )}
      {error && (
        <span className="mdms-live-sync-detail" role="status" title={error.message}>
          · {lastSyncedAt ? "update failed, showing last data — retrying" : "retrying"}
        </span>
      )}
    </div>
  );
}
