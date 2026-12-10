import { useEffect, useState } from "react";
import { Download, FileDown, RotateCcw } from "lucide-react";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { logAudit } from "../../../shared/audit/logAudit";
import { useEnterpriseLocale } from "../../../shared/hooks/useEnterpriseLocale";
import { usePolling } from "../../../shared/hooks/usePolling";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { exportToCsv } from "../../../shared/utils/csvUtils";
import { formatDateTime } from "../../../shared/utils/dateTimeFormat";
import { exportAuditLogsPdf } from "../../../shared/utils/pdfUtils";
import {
  getAuditActions,
  getAuditLogPage,
  getAuditLogsForExport,
  type AuditLogPage,
  type AuditLogQuery,
} from "../services/auditLogService";
import type { AuditLog } from "../types/auditLog";

const FILTER_KEYS = ["action", "result", "user", "from", "to"] as const;
/** New events appear without a reload. */
const POLL_INTERVAL_MS = 30_000;
/** Typed filters (search, user) are applied after the user stops typing. */
const TYPING_DELAY_MS = 400;

const ROLE_LABELS: Record<string, string> = {
  EnterpriseAdmin: "Enterprise admin",
  ZoneAdmin: "Zone admin",
  Customer: "Customer",
  System: "System",
};

const textFilter = (value: string | undefined) => (!value || value === "All" ? "" : value);

const formatResource = (log: AuditLog) =>
  log.resourceId ? `${log.resourceType} · ${log.resourceId}` : log.resourceType;

function AuditLogs() {
  const toast = useToast();
  const display = useEnterpriseLocale();
  const { query, updateQuery, setPage, setFilter, setPerPage } = useUrlListQuery({
    defaultSort: "timestamp",
    defaultOrder: "desc",
    defaultPerPage: 20,
    filterKeys: FILTER_KEYS,
  });

  const action = query.filters?.action ?? "All";
  const result = query.filters?.result ?? "All";
  const user = textFilter(query.filters?.user);
  const from = textFilter(query.filters?.from);
  const to = textFilter(query.filters?.to);
  const search = query.search ?? "";

  // Text inputs update the URL (and the server query) only after a short pause.
  const [searchDraft, setSearchDraft] = useState(search);
  const [userDraft, setUserDraft] = useState(user);
  useEffect(() => {
    if (searchDraft === search && userDraft === user) return undefined;
    const timer = setTimeout(() => {
      updateQuery((current) => ({
        ...current,
        page: 1,
        search: searchDraft,
        filters: { ...(current.filters ?? {}), user: userDraft || "All" },
      }));
    }, TYPING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchDraft, userDraft, search, user, updateQuery]);

  const [actions, setActions] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    getAuditActions()
      .then((list) => {
        if (active) setActions(list);
      })
      .catch((cause: unknown) => console.error("Unable to load audit actions.", cause));
    return () => {
      active = false;
    };
  }, []);

  const serverQuery: AuditLogQuery = {
    page: query.page,
    limit: query.perPage,
    action,
    result: result === "SUCCESS" || result === "FAILURE" ? result : "All",
    user,
    from,
    to,
    q: search,
  };
  const queryKey = JSON.stringify(serverQuery);
  const rangeError = from && to && from > to ? "The start date must be on or before the end date." : "";

  const logs = usePolling<AuditLogPage>(
    ({ signal }) => getAuditLogPage(serverQuery, signal),
    { key: queryKey, intervalMs: POLL_INTERVAL_MS, enabled: !rangeError },
  );
  const page = logs.data;
  const rows = page?.data ?? [];

  const [exporting, setExporting] = useState(false);

  const resetFilters = () => {
    setSearchDraft("");
    setUserDraft("");
    updateQuery((current) => ({
      ...current,
      page: 1,
      search: "",
      filters: { action: "All", result: "All", user: "All", from: "All", to: "All" },
    }));
  };

  const exportLogs = async (format: "csv" | "pdf") => {
    if (exporting) return;
    setExporting(true);
    const filters = { action, result: serverQuery.result, user, from, to, q: search };
    try {
      const { rows: exportRows, total } = await getAuditLogsForExport(filters);
      if (format === "csv") {
        exportToCsv(
          "mdms-audit-logs.csv",
          [
            { header: "Log ID", accessor: (row: AuditLog) => row.id },
            { header: "When", accessor: (row: AuditLog) => formatDateTime(row.timestamp, display) },
            { header: "Who", accessor: (row: AuditLog) => row.actorName },
            { header: "Role", accessor: (row: AuditLog) => row.actorRole },
            { header: "Action", accessor: (row: AuditLog) => row.action },
            { header: "Resource type", accessor: (row: AuditLog) => row.resourceType },
            { header: "Resource id", accessor: (row: AuditLog) => row.resourceId ?? "" },
            { header: "Description", accessor: (row: AuditLog) => row.description },
            { header: "Result", accessor: (row: AuditLog) => row.result },
          ],
          exportRows,
        );
      } else {
        exportAuditLogsPdf({
          rows: exportRows.map((row) => ({
            id: row.id,
            timestamp: formatDateTime(row.timestamp, display),
            user: `${row.actorName} (${row.actorRole})`,
            action: row.action,
            resource: `${formatResource(row)} — ${row.description}`,
            status: row.result === "SUCCESS" ? "Success" : "Failure",
          })),
        });
      }
      const note = exportRows.length < total ? ` (first ${exportRows.length} of ${total})` : "";
      toast.success(`Exported ${exportRows.length} audit event(s) to ${format.toUpperCase()}${note}.`);
      void logAudit({
        action: "EXPORT",
        resourceType: "AuditLogs",
        description: `Exported ${exportRows.length} audit events to ${format.toUpperCase()}`,
        metadata: { format, rows: exportRows.length, total, filters },
      });
    } catch (cause) {
      console.error("Unable to export audit logs.", cause);
      toast.error(`Failed to export audit logs to ${format.toUpperCase()}.`);
      void logAudit({
        action: "EXPORT",
        resourceType: "AuditLogs",
        description: `Audit log ${format.toUpperCase()} export failed`,
        result: "FAILURE",
        metadata: { format, filters },
      });
    } finally {
      setExporting(false);
    }
  };

  if (!page && !logs.error && !rangeError) return <LoadingState label="Loading audit logs..." />;
  if (!page && logs.error) {
    return <ErrorState description="Unable to load audit logs. Confirm the backend API is running." />;
  }

  return (
    <div className="audit-page">
      <section className="audit-hero">
        <div>
          <span className="audit-eyebrow">SECURITY &amp; MONITORING</span>
          <h2>Audit Logs</h2>
          <p>Who did what, to which resource, when — and whether it succeeded. Times are shown in {display.timeZone}.</p>
        </div>
        <LiveSyncIndicator lastSyncedAt={logs.lastSuccessAt} error={logs.error} />
      </section>

      <section className="audit-kpi-grid">
        <div className="audit-kpi">
          <span>Matching events</span>
          <strong>{page?.total ?? "—"}</strong>
          <small>With the current filters</small>
        </div>
        <div className="audit-kpi">
          <span>Successful</span>
          <strong>{page?.summary.success ?? "—"}</strong>
          <small>Completed actions</small>
        </div>
        <div className="audit-kpi">
          <span>Failed</span>
          <strong>{page?.summary.failure ?? "—"}</strong>
          <small>Refused or failed attempts</small>
        </div>
      </section>

      <section className="audit-table-panel">
        <div className="audit-panel-heading">
          <div>
            <h3>Activity history</h3>
            <p>Newest first. Filter by date, action, user or result.</p>
          </div>
          <div className="audit-panel-actions">
            <button type="button" className="cancel-button" disabled={exporting} onClick={() => void exportLogs("csv")}>
              <Download size={14} aria-hidden="true" /> Export CSV
            </button>
            <button type="button" className="submit-zone-button" disabled={exporting} onClick={() => void exportLogs("pdf")}>
              <FileDown size={14} aria-hidden="true" /> Export PDF
            </button>
          </div>
        </div>

        <div className="audit-filters">
          <input
            type="search"
            aria-label="Search audit logs"
            placeholder="Search description, resource, log id…"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
          />
          <input
            type="search"
            aria-label="Filter by user"
            placeholder="User name or id"
            value={userDraft}
            onChange={(event) => setUserDraft(event.target.value)}
          />
          <select aria-label="Filter by action" value={action} onChange={(event) => setFilter("action", event.target.value)}>
            <option value="All">All actions</option>
            {actions.map((code) => <option key={code} value={code}>{code}</option>)}
          </select>
          <select aria-label="Filter by result" value={result} onChange={(event) => setFilter("result", event.target.value)}>
            <option value="All">All results</option>
            <option value="SUCCESS">Success</option>
            <option value="FAILURE">Failure</option>
          </select>
          <label className="audit-date-filter">
            <span>From</span>
            <input type="date" value={from} max={to || undefined} onChange={(event) => setFilter("from", event.target.value || "All")} />
          </label>
          <label className="audit-date-filter">
            <span>To</span>
            <input type="date" value={to} min={from || undefined} onChange={(event) => setFilter("to", event.target.value || "All")} />
          </label>
          <button type="button" className="audit-reset-button" onClick={resetFilters}>
            <RotateCcw size={13} aria-hidden="true" /> Reset
          </button>
        </div>
        {rangeError && <p className="page-error" role="alert">{rangeError}</p>}

        <div className="audit-table-scroll">
          <table className="enterprise-table audit-table">
            <thead>
              <tr>
                <th>WHO</th>
                <th>WHAT</th>
                <th>RESOURCE</th>
                <th>WHEN</th>
                <th>RESULT</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((log) => (
                <tr key={log.id}>
                  <td data-label="Who">
                    <strong className="audit-actor">{log.actorName}</strong>
                    <small className="audit-sub">{ROLE_LABELS[log.actorRole] ?? log.actorRole}</small>
                  </td>
                  <td data-label="What">
                    <span className="audit-action">{log.action}</span>
                    <span className="audit-description">{log.description}</span>
                    {log.metadata && Object.keys(log.metadata).length > 0 && (
                      <details className="audit-meta">
                        <summary>Details</summary>
                        <pre>{JSON.stringify(log.metadata, null, 2)}</pre>
                      </details>
                    )}
                  </td>
                  <td data-label="Resource" title={formatResource(log)}>{formatResource(log)}</td>
                  <td data-label="When" title={log.id}>{formatDateTime(log.timestamp, display)}</td>
                  <td data-label="Result">
                    <span className={`audit-status ${log.result === "SUCCESS" ? "success" : "failed"}`}>
                      {log.result === "SUCCESS" ? "Success" : "Failure"}
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="empty-table-message">No audit events match your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {page && (
          <PaginationControls
            page={page.page}
            pages={page.pages}
            total={page.total}
            perPage={query.perPage}
            itemLabel="events"
            onPageChange={setPage}
            onPerPageChange={setPerPage}
          />
        )}
      </section>
    </div>
  );
}

export default AuditLogs;
