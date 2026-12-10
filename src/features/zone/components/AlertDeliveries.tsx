import { useEffect, useState } from "react";
import { getAlertDeliveries, type AlertDelivery } from "../services/zoneService";

const CHANNEL_LABELS: Record<AlertDelivery["channel"], string> = {
  InApp: "In-app",
  Email: "Email",
  Sms: "SMS",
};

/** Notifications sent (or skipped) for one alert, shown in the alert detail dialog. */
export function AlertDeliveries({ alertId }: { alertId: string }) {
  const [state, setState] = useState<{ alertId: string; rows?: AlertDelivery[]; error?: string } | null>(null);

  useEffect(() => {
    let active = true;
    getAlertDeliveries(alertId)
      .then((rows) => {
        if (active) setState({ alertId, rows });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load alert notifications.", cause);
        if (active) setState({ alertId, error: "Unable to load notifications for this alert." });
      });
    return () => {
      active = false;
    };
  }, [alertId]);

  const current = state?.alertId === alertId ? state : null;

  return (
    <div className="zone-alert-notes zone-alert-deliveries">
      <h3>Notifications</h3>
      {!current ? (
        <p className="zone-cell-subtitle">Loading…</p>
      ) : current.error ? (
        <p className="zone-error-text">{current.error}</p>
      ) : !current.rows || current.rows.length === 0 ? (
        <p className="zone-cell-subtitle">No notifications were sent for this alert.</p>
      ) : (
        <ul>
          {current.rows.map((row) => (
            <li key={row.id}>
              <span className="zone-delivery-who">
                <strong>{row.userName}</strong> · {row.role === "ZoneAdmin" ? "Zone admin" : row.role}
              </span>
              <span className="zone-delivery-channel">{CHANNEL_LABELS[row.channel]}</span>
              <span className={`zone-status zone-status-${row.status === "Sent" ? "success" : "muted"}`}>
                <i />
                {row.status}
              </span>
              <span className="zone-delivery-detail">
                {row.status === "Sent"
                  ? row.channel === "InApp" ? "Shown in the bell" : `Sent to ${row.recipient} (simulated)`
                  : `Skipped: ${row.reason ?? "channel off"}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
