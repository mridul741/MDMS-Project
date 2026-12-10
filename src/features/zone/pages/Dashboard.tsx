import { useEffect, useMemo, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Bell, ChevronRight, FileChartColumn, Gauge, MapPin, Plus, WalletCards, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import type { BillDayRecord } from "../../../shared/contracts/data";
import { usePolling } from "../../../shared/hooks/usePolling";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { formatAge } from "../../../shared/utils/dateTimeFormat";
import { DataTable, PageHeader, StatusBadge, UsageChart } from "../components/ZoneShared";
import {
  buildZoneConsumption,
  getAlertSummary,
  getAlerts,
  getZoneDailyReadings,
  getZoneLiveReadings,
  getZoneStats,
} from "../services/zoneService";

type Range = "Day" | "Week" | "Month" | "Year";

/** Stats and alerts change slowly and cost several requests, so refresh them less often. */
const SUMMARY_POLL_INTERVAL_MS = 30_000;
/** Readings older than this mean the zone's meters have stopped reporting. */
const READINGS_FRESH_MS = 5 * 60_000;

const loadZoneSummary = async () => {
  const [statsResponse, alertResponse, alertCounts] = await Promise.all([
    getZoneStats(),
    getAlerts({ page: 1, perPage: 5, status: "Pending", sort: "priority", order: "asc" }),
    getAlertSummary(),
  ]);
  return { stats: statsResponse.data[0] ?? null, alerts: alertResponse.data, alertCounts };
};

export default function Dashboard() {
  const [range, setRange] = useState<Range>("Week");
  const [daily, setDaily] = useState<BillDayRecord[] | null>(null);
  const [dailyError, setDailyError] = useState("");

  const summary = usePolling(loadZoneSummary, { intervalMs: SUMMARY_POLL_INTERVAL_MS });
  const live = usePolling(getZoneLiveReadings);

  useEffect(() => {
    let active = true;
    getZoneDailyReadings()
      .then((rows) => {
        if (active) setDaily(rows);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setDailyError("Unable to load zone consumption history.");
      });
    return () => { active = false; };
  }, []);

  const stats = summary.data?.stats ?? null;
  const alertResult = summary.data?.alerts ?? null;
  const alertCounts = summary.data?.alertCounts ?? null;
  const alerts = alertResult?.data ?? [];
  const loading = summary.data === undefined && summary.error === null;
  const error = summary.data === undefined && summary.error
    ? "Unable to load zone dashboard data. Confirm the backend API is running."
    : dailyError;

  // Wait for the first live poll (or its failure) so the chart does not jump.
  const chartReady = daily !== null && (live.data !== undefined || live.error !== null);
  const chart = useMemo(
    () => (chartReady ? buildZoneConsumption(range, live.data?.hourly ?? [], daily ?? []) : []),
    [chartReady, daily, live.data, range],
  );

  const latestReadingAt = live.data?.status.latestReadingAt ?? null;
  const latestReadingMs = latestReadingAt ? Date.parse(latestReadingAt) : NaN;
  const syncedAtMs = live.lastSuccessAt?.getTime() ?? NaN;
  const readingsFresh = Number.isFinite(latestReadingMs) && syncedAtMs - latestReadingMs <= READINGS_FRESH_MS;
  const readingsNote = !live.data
    ? "Checking meter readings…"
    : readingsFresh
      ? `Readings are up to date · ${live.data.status.reportingMeters}/${live.data.status.activeMeters} meters reporting`
      : Number.isFinite(latestReadingMs)
        ? `No new readings since ${formatAge(latestReadingMs, syncedAtMs)}`
        : "No readings received yet";

  const changeRange = (next: Range) => setRange(next);
  const displayDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <>
      <PageHeader
        title="Zone Dashboard"
        subtitle="Monitor meter performance, customer activity and electricity consumption."
        actions={<><span className="zone-chip"><MapPin size={14} /> {stats?.name || "your assigned zone"}</span><span className="zone-date-chip">{displayDate}</span></>}
      />
      {error && <p className="zone-error" role="alert">{error}</p>}
      <div className="zone-overview-label">
        <i /> Zone overview
        <LiveSyncIndicator lastSyncedAt={live.lastSuccessAt} error={live.error} latestReadingAt={latestReadingAt} />
      </div>
      <div className="zone-stats-grid">
        <article className="zone-stat-card">
          <div className="zone-stat-top"><span>Active meters</span><i className="zone-stat-icon blue"><Gauge size={20} /></i></div>
          <strong>{loading ? "—" : stats?.activeMeters.toLocaleString() ?? "0"}</strong>
          <div className="zone-stat-foot"><span className="zone-trend-up"><ArrowUpRight size={14} /> {stats?.connectivity ?? 0}%</span><span>connectivity</span><small>{stats?.totalMeters ?? 0} total</small></div>
        </article>
        <article className="zone-stat-card">
          <div className="zone-stat-top"><span>Average usage</span><i className="zone-stat-icon teal"><Zap size={20} /></i></div>
          <strong>{loading ? "—" : stats?.averageUsage ?? 0}<small> kWh</small></strong>
          <div className="zone-stat-foot"><span className="zone-trend-down"><ArrowDownRight size={14} /> {stats?.previousAverageUsage ? Math.abs(Math.round(((stats.averageUsage - stats.previousAverageUsage) / stats.previousAverageUsage) * 100)) : 0}%</span><span>vs. overall average</span><small>overall {stats?.previousAverageUsage ?? 0} kWh</small></div>
        </article>
        <article className="zone-stat-card">
          <div className="zone-stat-top"><span>Open alerts</span><i className="zone-stat-icon amber"><Bell size={20} /></i></div>
          <strong>{loading ? "—" : alertCounts?.open ?? 0}</strong>
          <div className="zone-stat-foot"><span className="zone-critical-text">{alertCounts?.critical ?? 0} critical</span><span className="zone-divider" /><span>{alertCounts?.acknowledged ?? 0} acknowledged</span><Link className="zone-text-link" to={APP_ROUTES.zone.alerts}>Review</Link></div>
        </article>
        <article className="zone-stat-card">
          <div className="zone-stat-top"><span>Outstanding bills</span><i className="zone-stat-icon blue"><WalletCards size={20} /></i></div>
          <strong>{loading ? "—" : `₹${(stats?.outstandingBalance ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</strong>
          <div className="zone-stat-foot">
            <span>{stats?.pendingBillsCount ?? 0} pending</span>
            <span className="zone-divider" />
            <span>{stats?.overdueBillsCount ?? 0} overdue</span>
            <small>Collected ₹{(stats?.totalRevenue ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}</small>
          </div>
        </article>
      </div>
      <div className="zone-dashboard-grid">
        {!chartReady ? (
          <section className="zone-panel zone-chart-panel">
            <header className="zone-panel-heading">
              <div><h2>Zone consumption</h2><p>Electricity usage across your assigned zone</p></div>
              <div className="zone-segmented" aria-label="Consumption range">
                {(["Day", "Week", "Month", "Year"] as const).map((value) => <button key={value} type="button" className={range === value ? "active" : ""} onClick={() => changeRange(value)}>{value}</button>)}
              </div>
            </header>
            <div className="zone-chart-loading">Loading consumption…</div>
          </section>
        ) : (
          <UsageChart
            title="Zone consumption"
            subtitle="Electricity usage across your assigned zone"
            data={chart.map((point) => ({ label: point.label, value: point.usage, previous: point.previous }))}
            actions={<div className="zone-segmented" aria-label="Consumption range">{(["Day", "Week", "Month", "Year"] as const).map((value) => <button key={value} type="button" className={range === value ? "active" : ""} onClick={() => changeRange(value)}>{value}</button>)}</div>}
          />
        )}
        <section className="zone-panel zone-overview-card">
          <div className="zone-panel-heading"><div><h2>Zone overview</h2><p>Your assigned service area</p></div><MapPin size={18} /></div>
          <div className="zone-map-art" role="img" aria-label={`${stats?.name || "Zone"} service area illustration`}>
            <svg viewBox="0 0 300 120" aria-hidden="true">
              <path d="M32 0 70 17 89 43 118 45 140 70 134 120H300V0Z" className="zone-map-land" />
              <path d="m42 0 41 35 28 3 35 38-5 44M99 0l7 42 39 25 6 53m45-120-25 46 32 37-8 37M233 0l-19 42 27 35-6 43M0 39l99 2 65 21 93-20M21 88l92-20 66 13 86 31" className="zone-map-road" />
              <path d="m113 26 53-11 38 32-9 42-49 14-35-32Z" className="zone-map-boundary" />
              <circle cx="160" cy="58" r="11" className="zone-map-pin" /><path d="M160 53v10m-5-5h10" className="zone-map-pin-cross" />
              <text x="177" y="62">{stats?.name || "Zone"}</text>
            </svg>
            <span><i /> {stats?.name || "your assigned zone"}</span>
          </div>
          <div className="zone-summary-list">
            <div><span>Total customers</span><strong>{stats?.customerCount ?? "—"}</strong></div>
            <div><span>Meter connectivity</span><strong className="zone-trend-up">{stats?.connectivity ?? "—"}% <Activity size={14} /></strong></div>
            <div><span>Zone status</span><StatusBadge value="Normal" /></div>
          </div>
          <div className={readingsFresh ? "zone-positive-note" : "zone-positive-note zone-readings-stale"}><i /> {readingsNote}</div>
        </section>
      </div>
      <section className="zone-quick-actions">
        <div><span className="zone-quick-icon"><Zap size={18} /></span><span><strong>Quick actions</strong><small>Keep your zone running smoothly.</small></span></div>
        <div className="zone-action-buttons">
          <Link className="zone-button zone-button-outline" to={APP_ROUTES.zone.reports}><FileChartColumn size={17} /> Generate report</Link>
          <Link className="zone-button" to={`${APP_ROUTES.zone.meters}?add=true`}><Plus size={17} /> Add meter</Link>
        </div>
      </section>
      <section className="zone-panel">
        <div className="zone-panel-heading">
          <div className="zone-panel-title"><h2>Unresolved alerts</h2><span className="zone-count-badge">{alertCounts?.unresolved ?? alertResult?.items ?? 0} unresolved</span></div>
          <Link className="zone-text-link" to={APP_ROUTES.zone.alerts}>View all alerts <ChevronRight size={16} /></Link>
        </div>
        <DataTable
          rows={alerts}
          rowKey={(alert) => alert.id}
          result={alertResult}
          page={1}
          onPageChange={() => undefined}
          pageSize={5}
          showPagination={false}
          loading={loading}
          columns={[
            { label: "ALERT ID", render: (alert) => <span className="zone-id">{alert.id}</span> },
            { label: "METER ID", render: (alert) => <Link className="zone-text-link" to={APP_ROUTES.zone.meterDetails(alert.meterId)}>{alert.meterId}</Link> },
            { label: "DESCRIPTION", render: (alert) => <span className="zone-alert-description">{alert.type}</span> },
            { label: "SEVERITY", render: (alert) => <StatusBadge value={alert.severity} /> },
            { label: "DATE", render: (alert) => new Date(alert.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) },
            { label: "STATUS", render: (alert) => <StatusBadge value={alert.status} /> },
          ]}
        />
      </section>
    </>
  );
}
