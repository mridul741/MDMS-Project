import { useState } from "react";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import { StatusBadge } from "../../../shared/components/SharedComponents";
import { useEnterpriseLocale } from "../../../shared/hooks/useEnterpriseLocale";
import { usePolling } from "../../../shared/hooks/usePolling";
import { formatDateTime } from "../../../shared/utils/dateTimeFormat";
import { getMyMeterAlerts, type MeterAlertRecord } from "../services/endUserPortalService";

/** Alerts change slowly for a single customer; refresh every 30 s. */
const POLL_INTERVAL_MS = 30_000;

const STATUS_TEXT: Record<MeterAlertRecord["status"], string> = {
  Open: "New — your zone team has been notified",
  Acknowledged: "Your zone team is looking into it",
  Resolved: "Resolved",
};

/**
 * Read-only list of alerts raised on the signed-in customer's own meters.
 * Customers cannot acknowledge or resolve alerts; that is done by their Zone Admin.
 */
export function MeterAlertsPanel({ userId }: { userId: string }) {
  const display = useEnterpriseLocale();
  const [showResolved, setShowResolved] = useState(false);
  const alerts = usePolling(getMyMeterAlerts, { key: userId, intervalMs: POLL_INTERVAL_MS });

  const all = alerts.data ?? [];
  const unresolved = all.filter((alert) => alert.status !== "Resolved");
  const visible = showResolved ? all : unresolved;
  const loading = alerts.data === undefined && alerts.error === null;

  return (
    <section className="meter-alerts-panel" aria-labelledby="meter-alerts-heading">
      <div className="meter-alerts-heading">
        <div>
          <h2 id="meter-alerts-heading">Meter alerts</h2>
          <p>Issues detected on your meters. Your zone team handles these.</p>
        </div>
        <div className="meter-alerts-controls">
          <LiveSyncIndicator lastSyncedAt={alerts.lastSuccessAt} error={alerts.error} />
          <label className="meter-alerts-toggle">
            <input
              type="checkbox"
              checked={showResolved}
              onChange={(event) => setShowResolved(event.target.checked)}
            />
            Show resolved
          </label>
        </div>
      </div>

      {loading ? (
        <p className="meter-alerts-empty">Loading meter alerts…</p>
      ) : alerts.error && alerts.data === undefined ? (
        <p className="meter-alerts-empty">Meter alerts are unavailable right now.</p>
      ) : visible.length === 0 ? (
        <p className="meter-alerts-empty">
          {showResolved ? "No alerts have been raised on your meters." : "No open alerts on your meters."}
        </p>
      ) : (
        <ul className="meter-alerts-list">
          {visible.map((alert) => (
            <li
              key={alert.id}
              className={`meter-alert meter-alert-${alert.severity.toLowerCase()} ${alert.status === "Resolved" ? "meter-alert-resolved" : ""}`.trim()}
            >
              <div className="meter-alert-top">
                <strong>{alert.title}</strong>
                <StatusBadge value={alert.severity} />
                <StatusBadge value={alert.status} />
              </div>
              <p>{alert.description}</p>
              <div className="meter-alert-meta">
                <span>Meter {alert.meterNumber}</span>
                <span>Raised {formatDateTime(alert.createdAt, display)}</span>
                <span>
                  {alert.status === "Resolved" && alert.resolvedAt
                    ? `Resolved ${formatDateTime(alert.resolvedAt, display)}`
                    : STATUS_TEXT[alert.status]}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
