import "./Dashboard.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { LiveSyncIndicator } from "../../../shared/components/LiveSyncIndicator";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import type {
  BillDayRecord,
  BillRecord,
  HourlyReadingRecord,
  MeterRecord,
  PaymentRecord,
  ZoneRecord,
} from "../../../shared/contracts/data";
import { usePolling } from "../../../shared/hooks/usePolling";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import {
  fetchLiveReadings,
  type LiveReadings,
} from "../../../shared/services/liveReadingsService";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateWeekDaily,
  aggregateYearMonthly,
  getLatestReadingDate,
  todayUtcDate,
  type ChartRange,
} from "../../../shared/utils/readingCharts";
import { useAuth } from "../../auth/context/useAuth";
import {
  getCustomerBills,
  getCustomerDailyReadings,
  getCustomerMeters,
  getZoneById,
} from "../services/endUserPortalService";
import { getCustomerPayments } from "../services/paymentService";

function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

const CHART_RANGES: readonly ChartRange[] = ["Day", "Week", "Month", "Year"];
const NO_HOURLY_READINGS: HourlyReadingRecord[] = [];

function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [meters, setMeters] = useState<MeterRecord[]>([]);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [dailyReadings, setDailyReadings] = useState<BillDayRecord[]>([]);
  const [zone, setZone] = useState<ZoneRecord | null>(null);

  // Live consumption: hourly kWh for yesterday + today, refreshed about every 10 s.
  const live = usePolling<LiveReadings>(
    (context) => fetchLiveReadings({ customerId: user?.id }, context),
    { enabled: Boolean(user), key: user?.id },
  );
  const hourlyReadings = live.data?.hourly ?? NO_HOURLY_READINGS;
  const [range, setRange] = useState<ChartRange>("Week");
  const [selectedMeterId, setSelectedMeterId] = useState("All");
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const error = loadState?.userId === user?.id ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      getCustomerMeters(user.id),
      getCustomerBills(user.id),
      getCustomerPayments(user.id),
      getCustomerDailyReadings(user.id),
      user.zoneId ? getZoneById(user.zoneId) : Promise.resolve(null),
    ])
      .then(([metersRes, billsRes, paymentsRes, dailyRes, zoneRes]) => {
        if (!active) return;
        setMeters(metersRes.data);
        setBills(billsRes.data);
        setPayments(paymentsRes);
        setDailyReadings(dailyRes.data);
        setZone(zoneRes ? zoneRes.data : null);
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customer dashboard.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load your dashboard data. Confirm the backend API is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  // Latest date with data, never in the future (daily records run to month end).
  const anchorDate = useMemo(() => {
    const today = todayUtcDate();
    return getLatestReadingDate(hourlyReadings, dailyReadings, today) ?? today;
  }, [dailyReadings, hourlyReadings]);

  const summary = useMemo(() => {
    const sortedBills = [...bills].sort((a, b) =>
      b.billingPeriod.localeCompare(a.billingPeriod),
    );
    const latestBill = sortedBills[0] ?? null;
    const lastPayment = [...payments]
      .filter((payment) => payment.status === "Success")
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0] ?? null;
    const unpaidBills = sortedBills.filter((b) => b.status !== "Paid");
    const outstandingBalance = unpaidBills.reduce((sum, b) => sum + b.amount, 0);

    // Month-to-date consumption, including today's live readings.
    const hasReadings = dailyReadings.length > 0 || hourlyReadings.length > 0;
    const latestPeriod = hasReadings
      ? anchorDate.slice(0, 7)
      : latestBill?.billingPeriod ?? "";
    const monthUnits = hasReadings
      ? aggregateMonthWeekly(hourlyReadings, dailyReadings, latestPeriod, {
          customerId: user?.id,
        }).reduce((sum, week) => sum + week.units, 0)
      : latestBill?.unitsConsumed ?? 0;

    return {
      latestBill,
      lastPayment,
      outstandingBalance,
      unpaidCount: unpaidBills.length,
      monthUnits,
      latestPeriod,
    };
  }, [anchorDate, bills, dailyReadings, hourlyReadings, payments, user?.id]);

  const chartSeries = useMemo(() => {
    if (!user) return [];
    const filter = { customerId: user.id, meterId: selectedMeterId };
    if (range === "Day") {
      return aggregateDayHourly(hourlyReadings, anchorDate, filter);
    }
    if (range === "Week") {
      return aggregateWeekDaily(hourlyReadings, dailyReadings, anchorDate, filter);
    }
    if (range === "Month") {
      return aggregateMonthWeekly(
        hourlyReadings,
        dailyReadings,
        anchorDate.slice(0, 7),
        filter,
      );
    }
    return aggregateYearMonthly(
      hourlyReadings,
      dailyReadings,
      anchorDate.slice(0, 4),
      filter,
    );
  }, [anchorDate, dailyReadings, hourlyReadings, range, selectedMeterId, user]);

  if (loading) return <LoadingState label="Loading your dashboard..." />;
  if (error) return <ErrorState description={error} />;

  const activeMeters = meters.filter((m) => m.status === "Active");
  const primaryMeter = activeMeters[0] ?? meters[0] ?? null;

  const stats = [
    {
      label: "Current Consumption",
      value: `${summary.monthUnits.toFixed(1)} kWh`,
      detail: summary.latestPeriod ? `Period: ${summary.latestPeriod}` : "Latest cycle",
      icon: "⚡",
    },
    {
      label: "Latest Monthly Bill",
      value: summary.latestBill ? formatCurrency(summary.latestBill.amount) : "₹0",
      detail: summary.latestBill
        ? `Due: ${summary.latestBill.dueDate} (${summary.latestBill.status})`
        : "No bills yet",
      icon: "🧾",
    },
    {
      label: "Outstanding Balance",
      value: formatCurrency(summary.outstandingBalance),
      detail:
        summary.unpaidCount > 0
          ? `${summary.unpaidCount} unpaid bill(s)`
          : "All bills paid",
      icon: "₹",
    },
    {
      label: "Last Payment",
      value: summary.lastPayment ? formatCurrency(summary.lastPayment.amount) : "—",
      detail: summary.lastPayment?.paidAt
        ? `Paid on ${summary.lastPayment.paidAt.slice(0, 10)}`
        : "No recent payment",
      icon: "✓",
    },
  ];

  return (
    <div className="dashboard">
      <section className="welcome-banner">
        <div>
          <p className="welcome-label">CUSTOMER DASHBOARD</p>
          <h1>Welcome back, {user?.name ?? "Customer"}!</h1>
          <p>Here is an overview of your electricity usage and account.</p>
        </div>

        <div className="meter-info">
          <span>Meter information</span>
          <strong>Zone: {zone?.name ?? user?.zoneId ?? "Unassigned"}</strong>
          <strong>
            Meter ID:{" "}
            {meters.length > 0
              ? meters.map((m) => m.meterNumber).join(", ")
              : "No meter assigned"}
          </strong>
          <span>
            Status: {primaryMeter ? primaryMeter.status : "—"} · {activeMeters.length} active
          </span>
        </div>
      </section>

      <section className="stats-grid">
        {stats.map((stat) => (
          <article className="stat-card" key={stat.label}>
            <div className="stat-card-top">
              <span>{stat.label}</span>
              <span className="stat-icon">{stat.icon}</span>
            </div>
            <h2>{stat.value}</h2>
            <p>{stat.detail}</p>
          </article>
        ))}
      </section>

      <section className="dashboard-panel" style={{ padding: "22px", borderRadius: "13px", border: "1px solid var(--mdms-border, #e7eaf0)", background: "var(--mdms-card, #fff)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: "18px" }}>Consumption Overview</h2>
            <p style={{ margin: "0 0 8px", fontSize: "13px", color: "var(--mdms-muted, #788397)" }}>
              Calculated from recorded meter readings ({range} · {anchorDate})
            </p>
            <LiveSyncIndicator
              lastSyncedAt={live.lastSuccessAt}
              error={live.error}
              latestReadingAt={live.data?.status.latestReadingAt}
            />
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
            {meters.length > 1 && (
              <select
                aria-label="Filter dashboard chart by meter"
                value={selectedMeterId}
                onChange={(e) => setSelectedMeterId(e.target.value)}
                style={{ padding: "7px 10px", borderRadius: "8px", border: "1px solid #dce2ec" }}
              >
                <option value="All">All Meters</option>
                {meters.map((meter) => (
                  <option key={meter.id} value={meter.id}>
                    {meter.meterNumber}
                  </option>
                ))}
              </select>
            )}
            <div role="tablist" aria-label="Consumption range" style={{ display: "inline-flex", gap: "4px", background: "#f3f5f9", padding: "4px", borderRadius: "8px" }}>
              {CHART_RANGES.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={range === item}
                  onClick={() => setRange(item)}
                  style={{
                    padding: "6px 12px",
                    border: 0,
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    background: range === item ? "#4268d5" : "transparent",
                    color: range === item ? "#fff" : "#475467",
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ width: "100%", height: 280 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartSeries}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="label" />
              <YAxis unit=" kWh" />
              <Tooltip formatter={(value) => [`${value} kWh`, "Consumption"]} />
              <Bar dataKey="units" name="Consumption (kWh)" fill="#4268d5" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="dashboard-content">
        <article className="dashboard-panel quick-actions-panel">
          <h2>Quick Actions</h2>
          <p>Access your account services</p>

          <div className="quick-actions">
            {summary.latestBill && (
              <button
                type="button"
                onClick={() => navigate(APP_ROUTES.user.billDetails(summary.latestBill!.id))}
              >
                View Latest Bill <span>→</span>
              </button>
            )}

            <button type="button" onClick={() => navigate(APP_ROUTES.user.bills)}>
              View Bill History <span>→</span>
            </button>

            <button type="button" onClick={() => navigate(APP_ROUTES.user.readings)}>
              View Detailed Usage <span>→</span>
            </button>

            <button type="button" onClick={() => navigate(APP_ROUTES.user.notifications)}>
              Manage Notifications <span>→</span>
            </button>
          </div>
        </article>
      </section>
    </div>
  );
}

export default Dashboard;
