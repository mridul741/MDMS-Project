import { useId, useState, type FormEvent } from "react";
import { AlertTriangle, Bell, CheckCircle2, Eye, ShieldCheck } from "lucide-react";
import { isAxiosError } from "axios";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import { useToast } from "../../../shared/components/useToast";
import { useEnterpriseLocale } from "../../../shared/hooks/useEnterpriseLocale";
import { usePolling } from "../../../shared/hooks/usePolling";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import {
  ALERT_NOTE_MAX_LENGTH,
  availableActions,
  noteRequired,
  validateAlertAction,
  type AlertAction,
} from "../../../shared/utils/alertLifecycle";
import { formatDateTime } from "../../../shared/utils/dateTimeFormat";
import { AlertDeliveries } from "../components/AlertDeliveries";
import { DataTable, Modal, PageHeader, SearchField, StatusBadge } from "../components/ZoneShared";
import { acknowledgeAlert, getAlertSummary, getAlerts, resolveAlert } from "../services/zoneService";
import type { ZoneAlert } from "../types/zone";

const ALERT_FILTER_KEYS = ["severity", "status", "rule", "meter"] as const;

const RULE_LABELS: Record<string, string> = {
  HIGH_CONSUMPTION: "High consumption",
  LOW_CONSUMPTION: "Low consumption",
  ABNORMAL_FREQUENCY: "Abnormal frequency",
  INACTIVE_METER: "Inactive meter",
};

const RULE_UNITS: Record<string, string> = {
  HIGH_CONSUMPTION: "kW",
  LOW_CONSUMPTION: "kW",
  ABNORMAL_FREQUENCY: "readings",
  INACTIVE_METER: "min",
};

const ACTION_LABELS: Record<AlertAction, string> = {
  acknowledge: "Acknowledge",
  resolve: "Resolve",
};

function formatMeasurement(alert: ZoneAlert): string {
  if (alert.value === null || alert.threshold === null) return "—";
  const unit = alert.rule ? RULE_UNITS[alert.rule] ?? "" : "";
  const digits = alert.rule === "ABNORMAL_FREQUENCY" ? 0 : alert.rule === "LOW_CONSUMPTION" ? 3 : 1;
  return `${alert.value.toFixed(digits)} / ${alert.threshold.toFixed(digits)} ${unit}`.trim();
}

function apiErrorMessage(cause: unknown, fallback: string): string {
  if (isAxiosError(cause)) {
    const detail = (cause.response?.data as { detail?: string } | undefined)?.detail;
    if (cause.response?.status === 409) {
      return `${detail ?? "This alert was already updated."} The list has been refreshed.`;
    }
    return detail ?? fallback;
  }
  return fallback;
}

export default function Alerts() {
  const toast = useToast();
  const display = useEnterpriseLocale();
  const noteFieldId = useId();
  const { query, updateQuery, setPage, setSearch, setFilter, setSort, setPerPage } = useUrlListQuery({
    defaultSort: "priority",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: ALERT_FILTER_KEYS,
  });
  const severity = query.filters?.severity ?? "All";
  const status = query.filters?.status ?? "All";
  const rule = query.filters?.rule ?? "All";
  const meterFilter = query.filters?.meter ?? "All";
  const meter = meterFilter === "All" ? "" : meterFilter;
  const search = query.search ?? "";
  const page = query.page;
  const queryKey = JSON.stringify([page, query.perPage, search, severity, status, rule, meter, query.sort, query.order]);

  // List + roll-up counts, refreshed about every 10 s so new alerts appear on their own.
  const live = usePolling(
    async () => {
      const [list, summary] = await Promise.all([
        getAlerts({
          page,
          perPage: query.perPage,
          search,
          status,
          severity,
          rule,
          meter,
          sort: query.sort,
          order: query.order,
        }),
        getAlertSummary(),
      ]);
      return { result: list.data, summary };
    },
    { key: queryKey },
  );

  const result = live.data?.result ?? null;
  const alerts = result?.data ?? [];
  const summary = live.data?.summary ?? null;
  const loading = live.data === undefined && live.error === null;
  const error = live.data === undefined && live.error ? "Unable to load alerts. Confirm the backend API is running." : "";

  const [selected, setSelected] = useState<ZoneAlert | null>(null);
  const [pending, setPending] = useState<{ alert: ZoneAlert; action: AlertAction } | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [saving, setSaving] = useState(false);

  const openAction = (alert: ZoneAlert, action: AlertAction) => {
    setPending({ alert, action });
    setNote("");
    setNoteError("");
  };

  const closeAction = () => {
    if (saving) return;
    setPending(null);
  };

  const submitAction = async (event: FormEvent) => {
    event.preventDefault();
    if (!pending || saving) return;
    const validation = validateAlertAction(pending.alert.status, pending.action, note);
    if (validation) {
      setNoteError(validation);
      return;
    }

    setSaving(true);
    try {
      const updated =
        pending.action === "acknowledge"
          ? await acknowledgeAlert(pending.alert.id, note)
          : await resolveAlert(pending.alert.id, note);
      toast.success(`Alert #${updated.id} ${updated.status.toLowerCase()}.`);
      setPending(null);
      setSelected((current) => (current?.id === updated.id ? updated : current));
    } catch (cause) {
      console.error("Alert action failed.", cause);
      const message = apiErrorMessage(cause, "Unable to update the alert.");
      setNoteError(message);
      toast.error(message);
    } finally {
      setSaving(false);
      live.refresh();
    }
  };

  const actionButtons = (alert: ZoneAlert) =>
    availableActions(alert.status).map((action) => (
      <button
        key={action}
        type="button"
        className={`zone-row-button zone-alert-action-${action}`}
        onClick={() => openAction(alert, action)}
      >
        {ACTION_LABELS[action]}
      </button>
    ));

  return (
    <>
      <PageHeader
        title="Alerts & Notifications"
        subtitle="Review, acknowledge and resolve meter alerts in your assigned zone."
        actions={<LiveSyncIndicator lastSyncedAt={live.lastSuccessAt} error={live.error} />}
      />
      {error && <p className="zone-error" role="alert">{error}</p>}

      <div className="zone-alert-summary">
        <article><i className="zone-stat-icon amber"><Bell size={19} /></i><span><strong>{summary?.open ?? "—"}</strong><small>Open</small></span></article>
        <article><i className="zone-stat-icon blue"><Eye size={19} /></i><span><strong>{summary?.acknowledged ?? "—"}</strong><small>Acknowledged</small></span></article>
        <article><i className="zone-stat-icon red"><AlertTriangle size={19} /></i><span><strong>{summary?.critical ?? "—"}</strong><small>Critical (unresolved)</small></span></article>
        <article><i className="zone-stat-icon teal"><CheckCircle2 size={19} /></i><span><strong>{summary?.resolved ?? "—"}</strong><small>Resolved</small></span></article>
      </div>

      {summary && summary.critical > 0 && (
        <div className="zone-alert-critical-banner" role="status">
          <AlertTriangle size={18} aria-hidden="true" />
          <span>
            <strong>{summary.critical} critical alert{summary.critical === 1 ? "" : "s"}</strong> need attention.
          </span>
          <button
            type="button"
            className="zone-button zone-button-outline"
            onClick={() =>
              updateQuery((current) => ({
                ...current,
                page: 1,
                sort: "priority",
                order: "asc",
                filters: { ...(current.filters ?? {}), severity: "Critical", status: "Pending" },
              }))
            }
          >
            Show critical
          </button>
        </div>
      )}

      <section className="zone-panel">
        <div className="zone-table-toolbar">
          <div><h2>Zone alerts <span className="zone-count-badge">{result?.items ?? "—"}</span></h2><p>Most urgent first: unresolved critical alerts are listed at the top.</p></div>
          <div className="zone-table-filters">
            <SearchField value={search} onChange={setSearch} placeholder="Search alert, customer..." />
            <SearchField value={meter} onChange={(value) => setFilter("meter", value)} placeholder="Meter number" />
            <select className="zone-select" aria-label="Filter alert status" value={status} onChange={(event) => setFilter("status", event.target.value)}>
              <option value="All">All statuses</option>
              <option value="Pending">Unresolved</option>
              <option value="Open">Open</option>
              <option value="Acknowledged">Acknowledged</option>
              <option value="Resolved">Resolved</option>
            </select>
            <select className="zone-select" aria-label="Filter alert severity" value={severity} onChange={(event) => setFilter("severity", event.target.value)}>
              <option value="All">All severities</option>
              <option>Critical</option>
              <option>High</option>
              <option>Medium</option>
              <option>Low</option>
            </select>
            <select className="zone-select" aria-label="Filter alert rule" value={rule} onChange={(event) => setFilter("rule", event.target.value)}>
              <option value="All">All rules</option>
              {Object.entries(RULE_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              <option value="MANUAL">Other (manual)</option>
            </select>
            <select
              className="zone-select"
              aria-label="Sort alerts"
              value={`${query.sort}|${query.order}`}
              onChange={(event) => {
                const [sort, order] = event.target.value.split("|");
                setSort(sort, order === "desc" ? "desc" : "asc");
              }}
            >
              <option value="priority|asc">Most urgent first</option>
              <option value="timestamp|desc">Newest first</option>
              <option value="timestamp|asc">Oldest first</option>
            </select>
            <select
              className="zone-select"
              aria-label="Rows per page"
              value={query.perPage}
              onChange={(event) => setPerPage(Number(event.target.value))}
            >
              {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size} per page</option>)}
            </select>
          </div>
        </div>
        <DataTable
          rows={alerts}
          rowKey={(alert) => alert.id}
          rowClassName={(alert) =>
            alert.severity === "Critical" && alert.status !== "Resolved" ? "zone-alert-row-critical" : undefined
          }
          result={result}
          page={page}
          pageSize={query.perPage}
          onPageChange={setPage}
          loading={loading}
          emptyText="No alerts match your filters."
          columns={[
            {
              label: "ALERT",
              render: (alert) => (
                <div>
                  <strong>{alert.type}</strong>
                  <small className="zone-cell-subtitle">#{alert.id} · {alert.rule ? RULE_LABELS[alert.rule] ?? alert.rule : "Manual"}</small>
                </div>
              ),
            },
            { label: "METER / CUSTOMER", render: (alert) => <div><strong>{alert.meterId}</strong><small className="zone-cell-subtitle">{alert.customerName}</small></div> },
            { label: "SEVERITY", render: (alert) => <StatusBadge value={alert.severity} /> },
            { label: "VALUE / LIMIT", render: (alert) => <span className="zone-alert-measure">{formatMeasurement(alert)}</span> },
            { label: "RAISED", render: (alert) => formatDateTime(alert.createdAt, display) },
            {
              label: "STATUS",
              render: (alert) => (
                <div>
                  <StatusBadge value={alert.status} />
                  {alert.status === "Acknowledged" && alert.acknowledgedBy && <small className="zone-cell-subtitle">by {alert.acknowledgedBy}</small>}
                  {alert.status === "Resolved" && alert.resolvedBy && <small className="zone-cell-subtitle">by {alert.resolvedBy}</small>}
                </div>
              ),
            },
            {
              label: "ACTIONS",
              render: (alert) => (
                <div className="zone-alert-actions">
                  {actionButtons(alert)}
                  <button type="button" className="zone-row-button" onClick={() => setSelected(alert)}>View</button>
                </div>
              ),
            },
          ]}
        />
      </section>

      <Modal title="Alert details" description="Meter alert in your assigned zone." open={selected !== null} onClose={() => setSelected(null)}>
        {selected && (
          <>
            <dl className="zone-detail-grid zone-customer-details">
              <div><dt>Alert ID</dt><dd>#{selected.id}</dd></div>
              <div><dt>Rule</dt><dd>{selected.rule ? RULE_LABELS[selected.rule] ?? selected.rule : "Manual"}</dd></div>
              <div><dt>Meter</dt><dd>{selected.meterId}</dd></div>
              <div><dt>Customer</dt><dd>{selected.customerName || "—"}</dd></div>
              <div><dt>Severity</dt><dd><StatusBadge value={selected.severity} /></dd></div>
              <div><dt>Status</dt><dd><StatusBadge value={selected.status} /></dd></div>
              <div><dt>Value / limit</dt><dd>{formatMeasurement(selected)}</dd></div>
              <div><dt>Raised</dt><dd>{formatDateTime(selected.createdAt, display)}</dd></div>
              {selected.acknowledgedAt && <div><dt>Acknowledged</dt><dd>{formatDateTime(selected.acknowledgedAt, display)} by {selected.acknowledgedBy}</dd></div>}
              {selected.resolvedAt && <div><dt>Resolved</dt><dd>{formatDateTime(selected.resolvedAt, display)} by {selected.resolvedBy}</dd></div>}
            </dl>
            <div className="zone-alert-description"><h3>{selected.type}</h3><p>{selected.description}</p></div>
            <div className="zone-alert-notes">
              <h3>Notes</h3>
              {selected.notes.length === 0 ? (
                <p className="zone-cell-subtitle">No notes yet.</p>
              ) : (
                <ol>
                  {selected.notes.map((item, index) => (
                    <li key={`${item.createdAt}-${index}`}>
                      <span><strong>{item.author}</strong> · {formatDateTime(item.createdAt, display)}</span>
                      <p>{item.text}</p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <AlertDeliveries alertId={selected.id} />
            {availableActions(selected.status).length > 0 && (
              <div className="zone-alert-actions zone-alert-modal-actions">{actionButtons(selected)}</div>
            )}
          </>
        )}
      </Modal>

      <Modal
        title={pending ? `${ACTION_LABELS[pending.action]} alert #${pending.alert.id}` : "Update alert"}
        description={pending ? `${pending.alert.type} · ${pending.alert.meterId} · ${pending.alert.severity}` : ""}
        open={pending !== null}
        onClose={closeAction}
      >
        {pending && (
          <form className="zone-alert-action-form" onSubmit={submitAction} noValidate>
            <p className="zone-alert-description-text">{pending.alert.description}</p>
            <label htmlFor={noteFieldId}>
              Note {noteRequired(pending.action) ? <span className="zone-required">(required)</span> : <span className="zone-cell-subtitle">(optional)</span>}
            </label>
            <textarea
              id={noteFieldId}
              className="zone-note-field"
              rows={4}
              maxLength={ALERT_NOTE_MAX_LENGTH}
              value={note}
              placeholder={pending.action === "resolve" ? "What was found and what was done?" : "Add context for your team (optional)"}
              aria-invalid={noteError ? true : undefined}
              aria-describedby={`${noteFieldId}-hint`}
              onChange={(event) => {
                setNote(event.target.value);
                if (noteError) setNoteError("");
              }}
            />
            <div id={`${noteFieldId}-hint`} className="zone-note-hint">
              {noteError ? <span className="zone-error-text" role="alert">{noteError}</span> : <span />}
              <span>{note.length}/{ALERT_NOTE_MAX_LENGTH}</span>
            </div>
            <div className="zone-alert-form-actions">
              <button type="button" className="zone-button zone-button-outline" onClick={closeAction} disabled={saving}>Cancel</button>
              <button type="submit" className="zone-button" disabled={saving}>
                <ShieldCheck size={16} aria-hidden="true" />
                {saving ? "Saving…" : ACTION_LABELS[pending.action]}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
