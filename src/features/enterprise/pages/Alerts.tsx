import { useEffect, useState } from "react";
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getAlertCounts, getAlertsPage } from "../services/alertService";
import { getZones } from "../services/zoneService";
import type { Alert } from "../types/alert";
import type { Zone } from "../types/zone";

const ALERT_FILTER_KEYS = ["severity", "status", "zoneId"] as const;

function Alerts() {
  const [zones, setZones] = useState<Zone[]>([]);
  const { query, updateQuery: setQuery } = useUrlListQuery({
    defaultSort: "timestamp",
    defaultOrder: "desc",
    defaultPerPage: 10,
    filterKeys: ALERT_FILTER_KEYS,
  });
  const [counts, setCounts] = useState<{
    total: number;
    critical: number;
    open: number;
    resolved: number;
  } | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const { items: alerts, result, loading, error } = useEnterprisePage<Alert>(
    getAlertsPage,
    query,
    "Unable to load alerts.",
  );

  useEffect(() => {
    let active = true;
    getZones()
      .then((response) => {
        if (active) setZones(response.data);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setSummaryError("Unable to load zone filter options.");
      });
    getAlertCounts()
      .then((response) => {
        if (active) setCounts(response);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setSummaryError("Unable to load alert summary counts.");
      });
    return () => {
      active = false;
    };
  }, []);

  const getZoneName = (zoneId: string) =>
    zones.find((zone) => zone.id === zoneId)?.name || zoneId;

  const setSort = (value: string) => {
    const [sort, order] = value.split("|");
    setQuery((current) => ({
      ...current,
      page: 1,
      sort,
      order: order === "desc" ? "desc" : "asc",
    }));
  };

  if (loading) return <LoadingState label="Loading alerts..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="enterprise-dashboard alerts-page">
      <section className="alerts-hero">
        <div>
          <span className="alerts-eyebrow">SYSTEM MONITORING</span>
          <h2>Alert Management Center</h2>
          <p>Monitor operational alerts and identify issues across all distribution zones.</p>
        </div>
        <div className="alerts-hero-icon">⚠</div>
      </section>

      <section className="alerts-kpi-grid">
        <article className="alert-kpi">
          <span>Total Alerts</span>
          <h3>{counts?.total ?? "..."}</h3>
          <small>All recorded alerts</small>
        </article>
        <article className="alert-kpi critical-kpi">
          <span>Critical Alerts</span>
          <h3>{counts?.critical ?? "..."}</h3>
          <small>Requires attention</small>
        </article>
        <article className="alert-kpi open-kpi">
          <span>Open Alerts</span>
          <h3>{counts?.open ?? "..."}</h3>
          <small>Awaiting resolution</small>
        </article>
        <article className="alert-kpi">
          <span>Resolved Alerts</span>
          <h3>{counts?.resolved ?? "..."}</h3>
          <small>Marked as resolved</small>
        </article>
      </section>
      {summaryError && (
        <ErrorState title="Alert summary unavailable" description={summaryError} />
      )}

      <section className="report-panel alerts-table-panel">
        <div className="report-panel-heading">
          <div>
            <span className="panel-eyebrow">ALERT MONITORING</span>
            <h3>All System Alerts</h3>
            <p>Search and filter alerts across distribution zones.</p>
          </div>
          <span className="record-count">{result?.items ?? 0} Records</span>
        </div>

        <div className="alerts-filters">
          <input
            type="search"
            aria-label="Search alerts"
            placeholder="Search alert ID, meter or description..."
            value={query.search ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              search: event.target.value,
            }))}
          />
          <select
            aria-label="Filter alerts by zone"
            value={query.filters?.zoneId ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, zoneId: event.target.value },
            }))}
          >
            <option value="All">All Zones</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.name}</option>
            ))}
          </select>
          <select
            aria-label="Filter alerts by severity"
            value={query.filters?.severity ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, severity: event.target.value },
            }))}
          >
            <option value="All">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select
            aria-label="Filter alerts by status"
            value={query.filters?.status ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, status: event.target.value },
            }))}
          >
            <option value="All">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Acknowledged">Acknowledged</option>
            <option value="Resolved">Resolved</option>
          </select>
          <select
            aria-label="Sort alerts"
            value={`${query.sort}|${query.order}`}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="timestamp|desc">Newest first</option>
            <option value="timestamp|asc">Oldest first</option>
            <option value="severity|asc">Severity A to Z</option>
            <option value="severity|desc">Severity Z to A</option>
            <option value="status|asc">Status A to Z</option>
            <option value="status|desc">Status Z to A</option>
          </select>
        </div>

        <div className="table-scroll">
          <table className="zones-table alerts-table">
            <thead>
              <tr>
                <th>ALERT</th>
                <th>ZONE</th>
                <th>METER</th>
                <th>SEVERITY</th>
                <th>STATUS</th>
                <th>DATE &amp; TIME</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((alert) => (
                <tr key={alert.id}>
                  <td>
                    <div className="alert-title-cell">
                      <strong>{alert.title}</strong>
                      <span>{alert.id}</span>
                    </div>
                  </td>
                  <td>{getZoneName(alert.zoneId)}</td>
                  <td>{alert.meterId}</td>
                  <td><span className={`severity-badge ${alert.severity.toLowerCase()}`}>{alert.severity}</span></td>
                  <td><span className={`alert-status ${alert.status.toLowerCase()}`}>{alert.status}</span></td>
                  <td>{new Date(alert.timestamp).toLocaleString("en-IN")}</td>
                </tr>
              ))}
              {alerts.length === 0 && (
                <tr><td colSpan={6} className="empty-state">No alerts match your filters.</td></tr>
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
            itemLabel="alerts"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
    </div>
  );
}

export default Alerts;
