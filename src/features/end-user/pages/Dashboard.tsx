
import "./Dashboard.css";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import {
  getEndUser,
  getEndUserBills,
  getEndUserMeters,
  getEndUserZone,
} from "../services/endUserService";
import type { EndUserBill, EndUserMeter, EndUserRecord } from "../types/endUser";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

interface DashboardData {
  customer: EndUserRecord;
  zoneName: string;
  meters: EndUserMeter[];
  bills: EndUserBill[];
}

const formatCurrency = (amount: number) =>
  `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const formatPeriod = (period?: string) => {
  if (!period) return "No billing history";
  const [year, month] = period.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
};

const formatDate = (date?: string | null) =>
  date
    ? new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "No payment recorded";

function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [data, setData] = useState<DashboardData | null>(null);
  const [loadState, setLoadState] = useState<{ customerId: string; error?: string } | null>(null);
  const loading = loadState?.customerId !== customerId;
  const error = loadState && loadState.customerId === customerId ? loadState.error ?? "" : "";

  useEffect(() => {
    let active = true;
    if (!customerId) return () => { active = false; };

    getEndUser(customerId)
      .then(async (customerResponse) => {
        const [meterResponse, billResponse, zoneResponse] = await Promise.all([
          getEndUserMeters(customerId),
          getEndUserBills(customerId, 1, 50),
          getEndUserZone(customerResponse.data.zoneId),
        ]);
        if (!active) return;
        setData({
          customer: customerResponse.data,
          zoneName: zoneResponse.data.name,
          meters: meterResponse.data,
          bills: billResponse.data.data,
        });
        setLoadState({ customerId });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load the customer dashboard.", cause);
        if (active) {
          setLoadState({
            customerId,
            error: "Unable to load your account data. Check whether JSON Server is running.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId]);

  if (!customerId) {
    return (
      <ErrorState
        title="Dashboard unavailable"
        description="The signed-in demo account is not linked to a customer record."
      />
    );
  }
  if (loading) return <LoadingState label="Loading your dashboard..." />;
  if (error || !data) {
    return (
      <ErrorState
        title="Dashboard unavailable"
        description={error || "No customer account data is available."}
      />
    );
  }

  const latestBill = data.bills[0];
  const unpaidBills = data.bills.filter((bill) => bill.status !== "Paid");
  const nextPayment = unpaidBills[0];
  const lastPayment = data.bills.find((bill) => bill.status === "Paid");
  const outstandingBalance = unpaidBills.reduce((total, bill) => total + bill.amount, 0);
  const stats = [
    {
      label: "Latest Consumption",
      value: `${(latestBill?.unitsConsumed ?? 0).toLocaleString("en-IN")} kWh`,
      detail: formatPeriod(latestBill?.billingPeriod),
      icon: "⚡",
    },
    {
      label: "Latest Bill",
      value: formatCurrency(latestBill?.amount ?? 0),
      detail: latestBill
        ? latestBill.status === "Paid"
          ? `Paid: ${formatDate(latestBill.paidDate)}`
          : `Due: ${formatDate(latestBill.dueDate)}`
        : "No bills available",
      icon: "🧾",
    },
    {
      label: "Outstanding Balance",
      value: formatCurrency(outstandingBalance),
      detail: unpaidBills.length ? `${unpaidBills.length} unpaid bill(s)` : "No payment pending",
      icon: "₹",
    },
    {
      label: "Last Payment",
      value: lastPayment ? formatCurrency(lastPayment.amount) : "—",
      detail: formatDate(lastPayment?.paidDate),
      icon: "✓",
    },
  ];

  return (
    <div className="dashboard">
      <section className="welcome-banner">
        <div>
          <p className="welcome-label">CUSTOMER DASHBOARD</p>
          <h1>Welcome back, {data.customer.name}!</h1>
          <p>Here's an overview of your electricity usage and account.</p>
        </div>

        <div className="meter-info">
          <span>Meter information</span>
          <strong>Zone: {data.zoneName}</strong>
          {data.meters.length > 0 ? (
            <strong>
              Meter{data.meters.length > 1 ? "s" : ""}:{" "}
              {data.meters.map((meter) => meter.meterNumber).join(", ")}
            </strong>
          ) : (
            <strong>No meters assigned</strong>
          )}
          <span>
            Latest bill: {latestBill ? formatPeriod(latestBill.billingPeriod) : "No billing history"}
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
            <button
              type="button"
              disabled={!nextPayment}
              onClick={() => {
                if (nextPayment) navigate(APP_ROUTES.user.billDetails(nextPayment.id));
              }}
            >
              {nextPayment ? "Pay Bill" : "No Bill Due"} <span>→</span>
            </button>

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
