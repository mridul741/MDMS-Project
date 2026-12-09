import { useEffect, useMemo, useState } from "react";
import { Download, FileDown } from "lucide-react";
import { useToast } from "../../../shared/components/useToast";
import { exportToCsv } from "../../../shared/utils/csvUtils";
import { exportAuditLogsPdf } from "../../../shared/utils/pdfUtils";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getAuditLogCounts, getAuditLogs, getAuditLogsPage } from "../services/auditLogService";
import type { EnterpriseListQuery } from "../services/listQuery";
import type { AuditLog } from "../types/auditLog";

function AuditLogs() {
  const toast = useToast();
  const [query, setQuery] = useState<EnterpriseListQuery>({
    page: 1,
    perPage: 10,
    search: "",
    filters: { user: "", status: "All", timestamp: "" },
    filterOperators: { user: "contains", timestamp: "startsWith" },
    sort: "timestamp",
    order: "desc",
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

  const getFilteredLogsForExport = async () => {
    const { data: allLogs } = await getAuditLogs();
    const search = query.search?.trim().toLowerCase() ?? "";
    const user = query.filters?.user?.trim().toLowerCase() ?? "";
    const status = query.filters?.status ?? "All";
    const timestamp = query.filters?.timestamp ?? "";

    return allLogs.filter((log) => {
      if (search && ![log.id, log.user, log.action, log.resource]
        .some((value) => value.toLowerCase().includes(search))) return false;
      if (user && !log.user.toLowerCase().includes(user)) return false;
      if (status !== "All" && log.status !== status) return false;
      if (timestamp && !log.timestamp.slice(0, 10).startsWith(timestamp)) return false;
      return true;
    });
  };

  const handleExportCsv = async () => {
    try {
      const filtered = await getFilteredLogsForExport();
      exportToCsv(
        "mdms-audit-logs.csv",
        [
          { header: "Log ID", accessor: (row) => row.id },
          { header: "Timestamp", accessor: (row) => row.timestamp },
          { header: "User", accessor: (row) => row.user },
          { header: "Action", accessor: (row) => row.action },
          { header: "Resource", accessor: (row) => row.resource },
          { header: "Status", accessor: (row) => row.status },
        ],
        filtered,
      );
      toast.success(`Exported ${filtered.length} audit log(s) to CSV.`);
    } catch (cause) {
      console.error("Unable to export audit logs.", cause);
      toast.error("Failed to export audit logs to CSV.");
    }
  };

  const handleExportPdf = async () => {
    try {
      const filtered = await getFilteredLogsForExport();
      exportAuditLogsPdf({
        rows: filtered.map((row) => ({
          id: row.id,
          timestamp: new Date(row.timestamp).toLocaleString("en-IN"),
          user: row.user,
          action: row.action,
          resource: row.resource,
          status: row.status,
        })),
      });
      toast.success(`Exported ${filtered.length} audit log(s) to PDF.`);
    } catch (cause) {
      console.error("Unable to export audit logs.", cause);
      toast.error("Failed to export audit logs to PDF.");
    }
  };

  if (loading) return <LoadingState label="Loading audit logs..." />;
  if (error) return <ErrorState description={error} />;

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
          <span className="audit-record-count">{result?.items ?? 0} matching records</span>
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
