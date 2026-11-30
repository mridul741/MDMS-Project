import { useEffect, useMemo, useState } from "react";
import {
  DataTable,
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getAuditLogCounts, getAuditLogsPage } from "../services/auditLogService";
import type { EnterpriseListQuery } from "../services/listQuery";
import type { AuditLog } from "../types/auditLog";

function AuditLogs() {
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
    "Unable to load audit logs. Please check JSON Server.",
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

        <DataTable
          data={logs}
          getRowKey={(log) => log.id}
          ariaLabel="Audit logs"
          scrollClassName="table-container"
          tableClassName="enterprise-table audit-table"
          hidePagination
          emptyTitle="No audit records found"
          emptyDescription="No audit records match the selected filters."
          columns={[
            { id: "log-id", header: "LOG ID", className: "audit-log-id", render: (log) => log.id },
            { id: "timestamp", header: "TIMESTAMP", render: (log) => formatDate(log.timestamp) },
            { id: "user", header: "USER", render: (log) => log.user },
            {
              id: "action",
              header: "ACTION",
              render: (log) => <span className="audit-action">{log.action}</span>,
            },
            { id: "resource", header: "RESOURCE", render: (log) => log.resource },
            {
              id: "status",
              header: "STATUS",
              render: (log) => (
                <span className={`audit-status ${log.status === "Success" ? "success" : "failed"}`}>
                  {log.status}
                </span>
              ),
            },
          ]}
        />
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
