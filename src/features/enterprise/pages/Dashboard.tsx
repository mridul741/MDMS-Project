
import FinancialDashboard from "../components/FinancialDashboard";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../../../services/http";
import type {
  BillDayRecord,
  HourlyReadingRecord,
} from "../../../shared/contracts/data";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import { usePolling } from "../../../shared/hooks/usePolling";
import {
  fetchLiveReadings,
  type LiveReadings,
} from "../../../shared/services/liveReadingsService";
import type { PollContext } from "../../../shared/utils/poller";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateWeekDaily,
  aggregateYearMonthly,
  getLatestReadingDate,
  todayUtcDate,
  type ChartRange,
} from "../../../shared/utils/readingCharts";
import { ZoneMap } from "../components/ZoneMap";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LabelList,
} from "recharts";

import { getZones } from "../services/zoneService";
import { getAllMeters } from "../services/meterService";
import { getAllEndUsers } from "../services/userService";
import { getZoneConsumption } from "../services/reportService";
import { getAlertSummary, getRecentAlerts } from "../services/alertService";
import { getAuditLogPage } from "../services/auditLogService";
import { useEnterpriseLocale } from "../../../shared/hooks/useEnterpriseLocale";
import { formatDateTime } from "../../../shared/utils/dateTimeFormat";

import type { Zone } from "../types/zone";
import type { Meter } from "../types/meter";
import type { EndUser } from "../types/endUser";
import type { ZoneConsumption } from "../types/zoneConsumption";
import type { Alert } from "../types/alert";
import type { AuditLog } from "../types/auditLog";

/** Consumption totals and alerts: refreshed less often than live readings. */
const SUMMARY_POLL_INTERVAL_MS = 30_000;
const NO_CONSUMPTION: ZoneConsumption[] = [];
const NO_ALERTS: Alert[] = [];
const NO_HOURLY_READINGS: HourlyReadingRecord[] = [];

const loadLiveSummary = async () => {
  // Counts come from the summary endpoint; only the 5 newest alerts are fetched for the list.
  const [consumptionRes, alertCounts, recentRes] = await Promise.all([
    getZoneConsumption(),
    getAlertSummary(),
    getRecentAlerts(5),
  ]);
  return {
    consumption: consumptionRes.data,
    alertCounts,
    alerts: recentRes,
  };
};

/** Hourly kWh per zone for yesterday + today (4 zones × ≤48 points). */
const loadLiveReadings = (context: PollContext<LiveReadings>) =>
  fetchLiveReadings({ groupBy: "zone" }, context);

function Dashboard() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [meters, setMeters] = useState<Meter[]>([]);
  const [consumers, setConsumers] = useState<EndUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [billDays, setBillDays] = useState<BillDayRecord[]>([]);
  const [trendRange, setTrendRange] = useState<ChartRange>("Week");
  const display = useEnterpriseLocale();

  const [initialLoading, setInitialLoading] = useState(true);
  const [initialError, setInitialError] = useState("");

  const summary = usePolling(loadLiveSummary, { intervalMs: SUMMARY_POLL_INTERVAL_MS });
  const live = usePolling(loadLiveReadings);
  const consumption = summary.data?.consumption ?? NO_CONSUMPTION;
  const alerts = summary.data?.alerts ?? NO_ALERTS;
  const hourlyReadings = live.data?.hourly ?? NO_HOURLY_READINGS;

  const loading =
    initialLoading || (summary.data === undefined && summary.error === null);
  const error =
    initialError ||
    (summary.data === undefined && summary.error
      ? "Unable to load dashboard data. Confirm the backend API is running."
      : "");

  useEffect(() => {
    let active = true;
    const loadDashboard = async () => {
      try {
        const [zoneRes, meterRes, consumerRes, logRes, dailyRes] = await Promise.all([
          getZones(),
          getAllMeters(),
          getAllEndUsers(),
          getAuditLogPage({ page: 1, limit: 5 }),
          API.get<BillDayRecord[]>("/billDays").catch(() => ({
            data: [] as BillDayRecord[],
          })),
        ]);
        if (!active) return;

        setZones(zoneRes.data);
        setMeters(meterRes.data);
        setConsumers(consumerRes.data);
        setLogs(logRes.data); // newest 5, already sorted by the server
        setBillDays(dailyRes.data);
      } catch {
        if (active) {
          setInitialError(
            "Unable to load dashboard data. Confirm the backend API is running."
          );
        }
      } finally {
        if (active) setInitialLoading(false);
      }
    };

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  // Dashboard calculations

  const activeMeters = meters.filter(
    (meter) => meter.status === "Active"
  ).length;

  const inactiveMeters = meters.length - activeMeters;

  const activeConsumers = consumers.filter(
    (consumer) => consumer.status === "Active"
  ).length;

  const alertCounts = summary.data?.alertCounts;
  const openAlertCount = alertCounts?.open ?? 0;
  const acknowledgedAlertCount = alertCounts?.acknowledged ?? 0;
  const criticalAlertCount = alertCounts?.critical ?? 0;

  const monthlyTotal = consumption.reduce(
    (sum, item) => sum + Number(item.monthly || 0),
    0
  );

  const highestZone = [...consumption].sort(
    (a, b) => Number(b.monthly) - Number(a.monthly)
  )[0];

  const lowestZone = [...consumption].sort(
    (a, b) => Number(a.monthly) - Number(b.monthly)
  ).at(-1);

  const getZoneName = (zoneId: string) =>
    zones.find((zone) => zone.id === zoneId)?.name ?? zoneId;

  const formatNumber = (value: number) =>
    value.toLocaleString("en-IN");

  const formatDate = (value: string) =>
    new Date(value).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

  // Recent alerts

  const recentAlerts = alerts;

  // Recent audit logs

  const recentLogs = logs;

  // Zone consumption chart data

  const sortedConsumption = [...consumption].sort(
    (a, b) => Number(b.monthly) - Number(a.monthly)
  );

  const zoneChartData = sortedConsumption.map((item) => ({
    zone: getZoneName(item.zoneId),
    monthly: Number(item.monthly) || 0,
  }));

  if (loading) {
    return (
      <div className="page-loading">
        Loading enterprise overview...
      </div>
    );
  }

  if (error) {
    return <div className="page-error">{error}</div>;
  }

  return (
    <div className="command-dashboard">

      {/* HERO */}

      <section className="command-hero">
        <div>
          <span className="command-eyebrow">
            ENTERPRISE CONTROL CENTER
          </span>

          <h2>Good day, Enterprise Admin</h2>

          <p>
            Here's an overview of your electricity distribution operations.
          </p>
        </div>

        <div className="command-date">
          <span>REPORTING PERIOD</span>

          <strong>
            {new Date().toLocaleDateString("en-IN", {
              month: "long",
              year: "numeric",
            })}
          </strong>

          <LiveSyncIndicator
            className="command-live-sync"
            lastSyncedAt={live.lastSuccessAt}
            error={live.error}
            latestReadingAt={live.data?.status.latestReadingAt}
          />
        </div>
      </section>

      {/* KPI CARDS */}

      <section className="command-kpis">
        <Link to={APP_ROUTES.enterprise.zones} className="command-kpi">
          <div className="command-kpi-top">
            <span className="command-kpi-icon blue">⌖</span>
            <span className="command-kpi-label">ZONE NETWORK</span>
          </div>

          <strong>{zones.length}</strong>

          <span className="command-kpi-caption">
            Distribution zones managed
          </span>
        </Link>

        <Link to={APP_ROUTES.enterprise.meters} className="command-kpi">
          <div className="command-kpi-top">
            <span className="command-kpi-icon purple">▤</span>
            <span className="command-kpi-label">METER NETWORK</span>
          </div>

          <strong>{formatNumber(meters.length)}</strong>

          <span className="command-kpi-caption">
            {activeMeters} active · {inactiveMeters} inactive
          </span>
        </Link>

        <Link to={APP_ROUTES.enterprise.users} className="command-kpi">
          <div className="command-kpi-top">
            <span className="command-kpi-icon green">♙</span>
            <span className="command-kpi-label">CONSUMERS</span>
          </div>

          <strong>{formatNumber(consumers.length)}</strong>

          <span className="command-kpi-caption">
            {activeConsumers} active consumers
          </span>
        </Link>

        <Link to={APP_ROUTES.enterprise.alerts} className="command-kpi">
          <div className="command-kpi-top">
            <span className="command-kpi-icon red">⚠</span>
            <span className="command-kpi-label">OPEN ALERTS</span>
          </div>

          <strong>{openAlertCount}</strong>

          <span className="command-kpi-caption">
            {criticalAlertCount} unresolved critical · {acknowledgedAlertCount} acknowledged
          </span>
        </Link>
      </section>

      {/* FINANCIAL DASHBOARD */}

      <FinancialDashboard />

      {/* ANALYTICS */}

      <section className="command-analytics-grid">

        {/* ZONE CONSUMPTION BAR CHART */}

        <div className="command-panel consumption-panel">

          <div className="command-panel-heading">
            <div>
              <span className="command-section-label">
                ENERGY ANALYTICS
              </span>

              <h3>Zone Consumption</h3>

              <p>
                Monthly electricity consumption by distribution zone
              </p>
            </div>
            <Link to={APP_ROUTES.enterprise.reports}>View reports →</Link>
          </div>

          <div className="consumption-total">
            <strong>{formatNumber(monthlyTotal)}</strong>
            <span>kWh total monthly consumption</span>
          </div>

          <div
            className="enterprise-chart-container consumption-chart"
            style={{
              width: "100%",
              height: 340,
              minHeight: 340,
              minWidth: 0,
              marginTop: 18,
              overflowX: "auto",
              overflowY: "hidden",
            }}
          >
            {zoneChartData.length > 0 ? (
              <BarChart
                width={1100}
                height={320}
                data={zoneChartData}
                layout="vertical"
                margin={{ top: 12, right: 105, left: 12, bottom: 12 }}
              >
                <defs>
                  <linearGradient
                    id="consumptionGradient"
                    x1="0"
                    y1="0"
                    x2="1"
                    y2="0"
                  >
                    <stop offset="0%" stopColor="#2563eb" />
                    <stop offset="100%" stopColor="#06b6d4" />
                  </linearGradient>
                </defs>

                <CartesianGrid
                  strokeDasharray="3 5"
                  horizontal={false}
                  stroke="#cbd5e1"
                />

                <XAxis
                  type="number"
                  domain={[0, "dataMax"]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickFormatter={(value) =>
                    Number(value).toLocaleString("en-IN")
                  }
                />

                <YAxis
                  type="category"
                  dataKey="zone"
                  width={105}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: "#64748b", fontSize: 12, fontWeight: 600 }}
                />

                <Tooltip
                  cursor={{ fill: "#eff6ff", opacity: 0.65 }}
                  contentStyle={{
                    border: "1px solid #cbd5e1",
                    borderRadius: "10px",
                    boxShadow: "0 8px 25px rgba(15,23,42,0.10)",
                    fontSize: "12px",
                  }}
                  formatter={(value) => [
                    `${Number(value).toLocaleString("en-IN")} kWh`,
                    "Monthly Consumption",
                  ]}
                />

                <Bar
                  dataKey="monthly"
                  name="Monthly Consumption"
                  fill="url(#consumptionGradient)"
                  radius={[0, 7, 7, 0]}
                  barSize={30}
                  isAnimationActive
                  animationDuration={1200}
                  animationEasing="ease-out"
                >
                  <LabelList
                    dataKey="monthly"
                    position="right"
                    offset={8}
                    formatter={(value) =>
                      `${Number(value).toLocaleString("en-IN")} kWh`
                    }
                    style={{
                      fill: "#64748b",
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  />
                </Bar>
              </BarChart>
            ) : (
              <p className="command-empty">
                No consumption data available.
              </p>
            )}
          </div>

          <div className="consumption-insights">
            <div>
              <span>Highest consumption</span>

              <strong>
                {highestZone
                  ? getZoneName(highestZone.zoneId)
                  : "—"}
              </strong>
            </div>

            <div>
              <span>Lowest consumption</span>

              <strong>
                {lowestZone
                  ? getZoneName(lowestZone.zoneId)
                  : "—"}
              </strong>
            </div>
          </div>

        </div>

      </section>

      {/* ALERTS AND ZONES */}

      <section className="command-lower-grid">

        {/* RECENT ALERTS */}

        <div className="command-panel">

          <div className="command-panel-heading">
            <div>
              <span className="command-section-label">
                ATTENTION REQUIRED
              </span>

              <h3>Recent Alerts</h3>

              <p>Latest meter and network notifications</p>
            </div>
            <Link to={APP_ROUTES.enterprise.alerts}>View all →</Link>
          </div>

          <div className="command-list">
            {recentAlerts.map((alert) => (
              <div
                className="command-list-item"
                key={alert.id}
              >
                <span
                  className={`command-severity ${alert.severity.toLowerCase()}`}
                />

                <div className="command-list-content">
                  <strong>{alert.title}</strong>

                  <span>
                    {alert.meterId} · {getZoneName(alert.zoneId)}
                  </span>
                </div>

                <div className="command-list-meta">
                  <span
                    className={`command-alert-status ${alert.status.toLowerCase()}`}
                  >
                    {alert.status}
                  </span>

                  <small>{formatDate(alert.timestamp)}</small>
                </div>
              </div>
            ))}

            {recentAlerts.length === 0 && (
              <p className="command-empty">
                No alerts available.
              </p>
            )}
          </div>

        </div>

        {/* ZONE OVERVIEW */}

        <div className="command-panel">

          <div className="command-panel-heading">
            <div>
              <span className="command-section-label">
                ZONE MANAGEMENT
              </span>

              <h3>Zone Overview</h3>

              <p>
                Distribution coverage and meter allocation
              </p>
            </div>
            <Link to={APP_ROUTES.enterprise.zones}>View all →</Link>
          </div>

          <div className="command-list">
            {zones.map((zone) => {
              const zoneMeters = meters.filter(
                (meter) => meter.zoneId === zone.id
              ).length;

              return (
                <Link
                  to={`/enterprise/zones/${zone.id}`}
                  className="command-zone-item"
                  key={zone.id}
                >
                  <div className="command-zone-avatar">
                    {zone.name.charAt(0)}
                  </div>

                  <div className="command-list-content">
                    <strong>{zone.name}</strong>

                    <span>
                      {zone.id} · {zone.admin}
                    </span>
                  </div>

                  <div className="command-list-meta">
                    <strong>{zoneMeters} meters</strong>

                    <span
                      className={`zone-state ${zone.status.toLowerCase()}`}
                    >
                      {zone.status}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

        </div>

      </section>

      {/* AUDIT ACTIVITY */}

      <section className="command-panel activity-panel">

        <div className="command-panel-heading">
          <div>
            <span className="command-section-label">
              SYSTEM MONITORING
            </span>

            <h3>Recent Activity</h3>

            <p>
              Latest recorded events from the audit log
            </p>
          </div>
          <Link to={APP_ROUTES.enterprise.auditLogs}>
            View audit logs →
          </Link>
        </div>

        <div className="activity-table-wrap">
          <table className="enterprise-table">

            <thead>
              <tr>
                <th>WHO</th>
                <th>ACTION</th>
                <th>RESOURCE</th>
                <th>WHEN</th>
                <th>RESULT</th>
              </tr>
            </thead>

            <tbody>
              {recentLogs.map((log) => {
                const resource = log.resourceId ? `${log.resourceType} ${log.resourceId}` : log.resourceType;
                return (
                  <tr key={log.id}>
                    <td className="activity-user" data-label="Who" title={`${log.actorName} (${log.actorRole})`}>{log.actorName}</td>
                    <td className="activity-action" data-label="Action" title={log.description}>{log.action}</td>
                    <td className="activity-resource" data-label="Resource" title={resource}>{resource}</td>
                    <td className="activity-time" data-label="When">{formatDateTime(log.timestamp, display)}</td>
                    <td data-label="Result">
                      <span className={`audit-status ${log.result === "SUCCESS" ? "success" : "failed"}`}>
                        {log.result === "SUCCESS" ? "Success" : "Failure"}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {recentLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="command-empty">
                    No activity records available.
                  </td>
                </tr>
              )}
            </tbody>

          </table>
        </div>

      </section>

      <ZoneMap />

      {/* ENTERPRISE CONSUMPTION TREND */}

      <section
        className="command-panel"
        style={{ marginBottom: 22 }}
      >
        <div className="command-panel-heading">
          <div>
            <span className="command-section-label">
              CALCULATED TREND
            </span>

            <h3>Enterprise Consumption Trend</h3>

            <p>
              Aggregated directly from hourly and daily meter readings.
            </p>
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            {(["Day", "Week", "Month", "Year"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={
                  trendRange === r
                    ? "submit-zone-button"
                    : "cancel-button"
                }
                onClick={() => setTrendRange(r)}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div style={{ width: "100%", height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={(() => {
                const today = todayUtcDate();
                const latest =
                  getLatestReadingDate(hourlyReadings, billDays, today) ?? today;

                if (trendRange === "Day") {
                  return aggregateDayHourly(hourlyReadings, latest);
                }

                if (trendRange === "Week") {
                  return aggregateWeekDaily(hourlyReadings, billDays, latest);
                }

                if (trendRange === "Month") {
                  return aggregateMonthWeekly(
                    hourlyReadings,
                    billDays,
                    latest.slice(0, 7)
                  );
                }

                return aggregateYearMonthly(
                  hourlyReadings,
                  billDays,
                  latest.slice(0, 4)
                );
              })()}
            >
              <CartesianGrid
                strokeDasharray="3 5"
                vertical={false}
                stroke="#cbd5e1"
              />

              <XAxis
                dataKey="label"
                tick={{ fill: "#64748b", fontSize: 11 }}
              />

              <YAxis
                tick={{ fill: "#64748b", fontSize: 11 }}
              />

              <Tooltip />

              <Bar
                dataKey="units"
                fill="#4f46e5"
                radius={[6, 6, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

    </div>
  );
}

export default Dashboard;
