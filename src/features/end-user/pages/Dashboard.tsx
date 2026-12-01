import "./Dashboard.css";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import type { BillDayRecord, BillRecord, MeterRecord, ZoneRecord } from "../../../shared/contracts/data";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useAuth } from "../../auth/context/useAuth";
import {
  getCustomerBills,
  getCustomerDailyReadings,
  getCustomerMeters,
  getZoneById,
} from "../services/endUserPortalService";

function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [meters, setMeters] = useState<MeterRecord[]>([]);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [dailyReadings, setDailyReadings] = useState<BillDayRecord[]>([]);
  const [zone, setZone] = useState<ZoneRecord | null>(null);
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const error = loadState?.userId === user?.id ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      getCustomerMeters(user.id),
      getCustomerBills(user.id),
      getCustomerDailyReadings(user.id),
      user.zoneId ? getZoneById(user.zoneId) : Promise.resolve(null),
    ])
      .then(([metersRes, billsRes, dailyRes, zoneRes]) => {
        if (!active) return;
        setMeters(metersRes.data);
        setBills(billsRes.data);
        setDailyReadings(dailyRes.data);
        setZone(zoneRes ? zoneRes.data : null);
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customer dashboard.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load your dashboard data. Confirm JSON Server is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  const summary = useMemo(() => {
    const sortedBills = [...bills].sort((a, b) =>
      b.billingPeriod.localeCompare(a.billingPeriod),
    );
    const latestBill = sortedBills[0] ?? null;
    const lastPaidBill = sortedBills.find((b) => b.status === "Paid") ?? null;
    const unpaidBills = sortedBills.filter((b) => b.status !== "Paid");
    const outstandingBalance = unpaidBills.reduce((sum, b) => sum + b.amount, 0);

    const latestPeriod =
      dailyReadings.length > 0
        ? dailyReadings[dailyReadings.length - 1].date.slice(0, 7)
        : latestBill?.billingPeriod ?? "";
    const monthUnits =
      dailyReadings.length > 0
        ? dailyReadings
            .filter((r) => r.date.startsWith(latestPeriod))
            .reduce((sum, r) => sum + r.units, 0)
        : latestBill?.unitsConsumed ?? 0;

    return {
      latestBill,
      lastPaidBill,
      outstandingBalance,
      unpaidCount: unpaidBills.length,
      monthUnits,
      latestPeriod,
    };
  }, [bills, dailyReadings]);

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
      value: summary.lastPaidBill ? formatCurrency(summary.lastPaidBill.amount) : "—",
      detail: summary.lastPaidBill?.paidDate
        ? `Paid on ${summary.lastPaidBill.paidDate}`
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
