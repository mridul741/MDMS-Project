import { useEffect, useMemo, useState } from "react";
import { Download, FileDown } from "lucide-react";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { getFilteredResource } from "../../../shared/services/listQuery";
import { exportToCsv } from "../../../shared/utils/csvUtils";
import { exportAuditLogsPdf } from "../../../shared/utils/pdfUtils";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getAuditLogCounts, getAuditLogsPage } from "../services/auditLogService";
import type { AuditLog } from "../types/auditLog";

const AUDIT_FILTER_KEYS = ["user", "status", "timestamp"] as const;
const AUDIT_FILTER_OPERATORS = {
  user: "contains",
  timestamp: "startsWith",
} as const;

function AuditLogs() {
  const toast = useToast();
  const { query, updateQuery: setQuery } = useUrlListQuery({
    defaultSort: "timestamp",
    defaultOrder: "desc",
    defaultPerPage: 10,
    filterKeys: AUDIT_FILTER_KEYS,
    filterOperators: AUDIT_FILTER_OPERATORS,
  });
  const [counts, setCounts] = useState<{
    total: number;
    success: number;
    failed: number;
  } | null>(null);
  const [countsError, setCountsError] = useState("");
  const { items: logs, result, loading, error } = useEnterprisePage<AuditLog>(
    getAuditLogsPage,
    query,
    "Unable to load audit logs. Confirm the backend API is running.",
  );

  useEffect(() => {
    let active = true;
    getAuditLogCounts()
      .then((response) => {
        if (active) setCounts(response);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setCountsError("Unable to load audit log summary counts.");
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleUsers = useMemo(
    () => new Set(logs.map((log) => log.user)).size,
    [logs],
  );

  const formatDate = (timestamp: string) =>
    new Date(timestamp).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const setSort = (value: string) => {
    const [sort, order] = value.split("|");
    setQuery((current) => ({
      ...current,
      page: 1,
      sort,
      order: order === "desc" ? "desc" : "asc",
    }));
  };

  if (loading) return <LoadingState label="Loading audit logs..." />;
  if (error) return <ErrorState description={error} />;

  const handleExportCsv = async () => {
    const allMatching = await getFilteredResource<AuditLog>(
      "/auditLogs",
      query,
      ["id", "user", "action", "resource"],
    );
    exportToCsv(
      "enterprise-audit-logs.csv",
      [
        { header: "Log ID", accessor: (l) => l.id },
        { header: "Timestamp", accessor: (l) => l.timestamp },
        { header: "User", accessor: (l) => l.user },
        { header: "Action", accessor: (l) => l.action },
        { header: "Resource", accessor: (l) => l.resource },
        { header: "Status", accessor: (l) => l.status },
      ],
      allMatching,
    );
    toast.success(`Exported ${allMatching.length} audit log(s) to CSV.`);
  };

  const handleExportPdf = async () => {
    const allMatching = await getFilteredResource<AuditLog>(
      "/auditLogs",
      query,
      ["id", "user", "action", "resource"],
    );
    exportAuditLogsPdf({ rows: allMatching });
    toast.success(`Exported ${allMatching.length} audit log(s) to PDF.`);
  };

  return (
    <div className="audit-page">
      <section className="audit-hero">
        <div>
          <span className="audit-eyebrow">SECURITY &amp; MONITORING</span>
          <h2>Audit Logs</h2>
          <p>Monitor user activities and review system access history across the enterprise.</p>
        </div>
        <div className="audit-hero-icon">⌁</div>
      </section>

      <section className="audit-kpi-grid">
        <div className="audit-kpi">
          <span>Total Activities</span>
          <strong>{counts?.total ?? "..."}</strong>
          <small>Recorded events</small>
        </div>
        <div className="audit-kpi">
          <span>Successful Activities</span>
          <strong>{counts?.success ?? "..."}</strong>
          <small>Completed successfully</small>
        </div>
        <div className="audit-kpi">
          <span>Failed Activities</span>
          <strong>{counts?.failed ?? "..."}</strong>
          <small>Unsuccessful events</small>
        </div>
        <div className="audit-kpi">
          <span>Users on This Page</span>
          <strong>{visibleUsers}</strong>
          <small>Unique users in current results page</small>
        </div>
      </section>
      {countsError && (
        <ErrorState title="Audit summary unavailable" description={countsError} />
      )}

      <section className="audit-table-panel">
        <div className="audit-panel-heading">
          <div>
            <h3>Activity History</h3>
            <p>Review and filter recorded system activities.</p>
          </div>
          <div className="audit-panel-actions">
            <span className="audit-record-count">{result?.items ?? 0} matching records</span>
            <button type="button" className="cancel-button" onClick={() => void handleExportCsv()}>
              <Download size={14} style={{ verticalAlign: "middle", marginRight: 4 }} /> Export CSV
            </button>
            <button type="button" className="submit-zone-button" onClick={() => void handleExportPdf()}>
              <FileDown size={14} style={{ verticalAlign: "middle", marginRight: 4 }} /> Export PDF
            </button>
          </div>
        </div>

        <div className="audit-filters">
          <input
            type="search"
            aria-label="Search audit logs"
            placeholder="Search ID, action or resource..."
            value={query.search ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              search: event.target.value,
            }))}
          />
          <input
            type="search"
            aria-label="Filter audit logs by user"
            placeholder="Filter by user..."
            value={query.filters?.user ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, user: event.target.value },
            }))}
          />
          <select
            aria-label="Filter audit logs by status"
            value={query.filters?.status ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, status: event.target.value },
            }))}
          >
            <option value="All">All Statuses</option>
            <option value="Success">Success</option>
            <option value="Failed">Failed</option>
          </select>
          <input
            type="date"
            aria-label="Filter audit logs by date"
            value={query.filters?.timestamp ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, timestamp: event.target.value },
            }))}
          />
          <select
            aria-label="Sort audit logs"
            value={`${query.sort}|${query.order}`}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="timestamp|desc">Newest first</option>
            <option value="timestamp|asc">Oldest first</option>
            <option value="user|asc">User A to Z</option>
            <option value="user|desc">User Z to A</option>
            <option value="status|asc">Status A to Z</option>
            <option value="status|desc">Status Z to A</option>
          </select>
          <button
            type="button"
            className="audit-reset-button"
            onClick={() => setQuery((current) => ({
              ...current,
              page: 1,
              search: "",
              filters: { user: "", status: "All", timestamp: "" },
            }))}
          >
            Reset
          </button>
        </div>

        <div className="audit-table-scroll">
          <table className="enterprise-table audit-table">
            <thead>
              <tr>
                <th>LOG ID</th>
                <th>TIMESTAMP</th>
                <th>USER</th>
                <th>ACTION</th>
                <th>RESOURCE</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="audit-log-id" data-label="Log ID" title={log.id}>{log.id}</td>
                  <td data-label="Timestamp" title={formatDate(log.timestamp)}>{formatDate(log.timestamp)}</td>
                  <td data-label="User" title={log.user}>{log.user}</td>
                  <td data-label="Action" title={log.action}><span className="audit-action">{log.action}</span></td>
                  <td data-label="Resource" title={log.resource}>{log.resource}</td>
                  <td data-label="Status">
                    <span className={`audit-status ${log.status === "Success" ? "success" : "failed"}`}>
                      {log.status}
                    </span>
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={6} className="empty-table-message">No audit records match your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {result && (
          <PaginationControls
            page={query.page}
            pages={result.pages}
            total={result.items}
            perPage={query.perPage}
            itemLabel="activities"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
    </div>
  );
}

export default AuditLogs;
