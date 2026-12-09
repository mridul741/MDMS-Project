
import { useEffect, useState } from "react";
import API from "../../../services/http";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LabelList,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

interface FinancialDashboardData {
  generatedAt: string;
  totalRevenue: number;
  paidBills: {
    count: number;
  };
  pendingBills: {
    count: number;
    outstandingAmount: number;
  };
  overdueBills: {
    count: number;
    outstandingAmount: number;
  };
  totalOutstandingAmount: number;
  monthlyRevenue: {
    month: string;
    year: number;
    monthNumber: number;
    revenue: number;
  }[];
}

const EMPTY_DATA: FinancialDashboardData = {
  generatedAt: "",
  totalRevenue: 0,
  paidBills: { count: 0 },
  pendingBills: { count: 0, outstandingAmount: 0 },
  overdueBills: { count: 0, outstandingAmount: 0 },
  totalOutstandingAmount: 0,
  monthlyRevenue: [],
};

function FinancialDashboard() {
  const [data, setData] = useState<FinancialDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadFinancialDashboard = async () => {
      try {
        const response = await API.get<FinancialDashboardData>(
          "/dashboard/enterprise/financial"
        );

        setData(response.data);
      } catch {
        setError("Unable to load financial dashboard data.");
      } finally {
        setLoading(false);
      }
    };

    loadFinancialDashboard();
  }, []);

  const formatCurrency = (amount: number) =>
    `₹${Number(amount || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  if (loading) {
    return (
      <section className="command-panel">
        Loading financial dashboard...
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="command-panel">
        <h3>Financial Overview</h3>
        <p className="command-empty">
          {error || "Financial data unavailable."}
        </p>
      </section>
    );
  }

  const safeData = {
    ...EMPTY_DATA,
    ...data,
    paidBills: {
      ...EMPTY_DATA.paidBills,
      ...data.paidBills,
    },
    pendingBills: {
      ...EMPTY_DATA.pendingBills,
      ...data.pendingBills,
    },
    overdueBills: {
      ...EMPTY_DATA.overdueBills,
      ...data.overdueBills,
    },
  };

  const monthlyRevenue = [...(safeData.monthlyRevenue || [])].sort(
    (a, b) =>
      a.year - b.year || a.monthNumber - b.monthNumber
  );

  const financialCards = [
    {
      title: "TOTAL REVENUE",
      value: formatCurrency(safeData.totalRevenue),
      description: "Successfully collected payments",
      color: "#16a34a",
    },
    {
      title: "PAID BILLS",
      value: safeData.paidBills.count.toLocaleString("en-IN"),
      description: "Bills successfully paid",
      color: "#2563eb",
    },
    {
      title: "PENDING BILLS",
      value: safeData.pendingBills.count.toLocaleString("en-IN"),
      description: formatCurrency(
        safeData.pendingBills.outstandingAmount
      ),
      color: "#d97706",
    },
    {
      title: "OVERDUE BILLS",
      value: safeData.overdueBills.count.toLocaleString("en-IN"),
      description: formatCurrency(
        safeData.overdueBills.outstandingAmount
      ),
      color: "#dc2626",
    },
  ];

  return (
    <section style={{ marginBottom: 22 }}>
      <div className="command-panel" style={{ marginBottom: 18 }}>
        <div className="command-panel-heading">
          <div>
            <span className="command-section-label">
              FINANCIAL MANAGEMENT
            </span>

            <h3>Financial Overview</h3>

            <p>
              Revenue collection and outstanding electricity bills
            </p>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
            gap: 16,
            marginTop: 20,
          }}
        >
          {financialCards.map((card) => (
            <div
              key={card.title}
              style={{
                padding: 18,
                border: "1px solid var(--mdms-border)",
                borderRadius: 12,
                background: "var(--mdms-card)",
                borderTop: `4px solid ${card.color}`,
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "var(--mdms-muted)",
                  letterSpacing: 0.6,
                }}
              >
                {card.title}
              </span>

              <h2
                style={{
                  fontSize: 23,
                  margin: "12px 0 6px",
                  color: "var(--mdms-text)",
                }}
              >
                {card.value}
              </h2>

              <span style={{ fontSize: 12, color: "var(--mdms-muted)" }}>
                {card.description}
              </span>
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: 18,
            padding: 16,
            background: "var(--mdms-bg)",
            borderRadius: 10,
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <strong>Total Outstanding Amount</strong>

          <strong style={{ color: "var(--mdms-danger)", fontSize: 18 }}>
            {formatCurrency(safeData.totalOutstandingAmount)}
          </strong>
        </div>
      </div>

      <div className="command-panel">
        <div className="command-panel-heading">
          <div>
            <span className="command-section-label">
              REVENUE ANALYTICS
            </span>

            <h3>Monthly Revenue</h3>

            <p>
              {import.meta.env.DEV
                ? "Successful payments, including labeled Development demo history."
                : "Successfully collected payments by month."}
            </p>
          </div>
        </div>

        {monthlyRevenue.length > 0 && (
          <div className="monthly-revenue-breakdown" aria-label="Monthly revenue amounts">
            {monthlyRevenue.map((item) => (
              <div
                className="monthly-revenue-item"
                key={`${item.year}-${item.monthNumber}`}
              >
                <span>{item.month}</span>
                <strong>{formatCurrency(item.revenue)}</strong>
              </div>
            ))}
          </div>
        )}
        <div style={{ width: "100%", height: 300, marginTop: 20 }}>
          {monthlyRevenue.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={monthlyRevenue}
                margin={{ top: 10, right: 20, left: 10, bottom: 5 }}
              >
                <CartesianGrid
                  strokeDasharray="3 5"
                  vertical={false}
                  stroke="var(--mdms-border)"
                />

                <XAxis
                  dataKey="month"
                  tick={{ fill: "var(--mdms-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />

                <YAxis
                  tick={{ fill: "var(--mdms-muted)", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value) =>
                    `₹${Number(value).toLocaleString("en-IN")}`
                  }
                />

                <Tooltip
                  formatter={(value) => [
                    formatCurrency(Number(value)),
                    "Revenue",
                  ]}
                  contentStyle={{
                    borderRadius: 10,
                    border: "1px solid var(--mdms-border)",
                    backgroundColor: "var(--mdms-card)",
                    color: "var(--mdms-text)",
                  }}
                />

                <Bar
                  dataKey="revenue"
                  name="Revenue"
                  fill="#2563eb"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={45}
                >
                  <LabelList
                    dataKey="revenue"
                    position="top"
                    offset={6}
                    formatter={(value) => formatCurrency(Number(value))}
                    style={{ fill: "var(--mdms-muted)", fontSize: 10 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="command-empty">
              No monthly revenue data available.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export default FinancialDashboard;
