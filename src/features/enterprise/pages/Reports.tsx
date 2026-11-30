
import { useEffect, useMemo, useState } from "react";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataTable } from "../../../shared/components/SharedComponents";
import { getZoneConsumptionComparison } from "../services/reportService";

import type { ConsumptionPeriod } from "../types/zoneConsumption";
import type { ZoneConsumptionComparison } from "../services/reportService";

function Reports() {
  const [records, setRecords] = useState<ZoneConsumptionComparison[]>([]);
  const [period, setPeriod] = useState<ConsumptionPeriod>("monthly");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    getZoneConsumptionComparison()
      .then((consumptionRecords) => {
        setRecords(consumptionRecords);
      })
      .catch((err: unknown) => {
        console.error(err);
        setError("Unable to load consumption reports.");
      })
      .finally(() => setLoading(false));
  }, []);

  const reportData = useMemo(() => {
    return records.map((record) => ({
        zoneId: record.zoneId,
        zoneName: record.zoneName,
        consumption: record[period],
      }));
  }, [records, period]);

  const totalConsumption = reportData.reduce(
    (total, item) => total + item.consumption,
    0
  );

  const highestZone = reportData.reduce<
    (typeof reportData)[number] | null
  >(
    (highest, item) =>
      !highest || item.consumption > highest.consumption
        ? item
        : highest,
    null
  );

  const lowestZone = reportData.reduce<
    (typeof reportData)[number] | null
  >(
    (lowest, item) =>
      !lowest || item.consumption < lowest.consumption
        ? item
        : lowest,
    null
  );

  const maxConsumption = Math.max(
    ...reportData.map((item) => item.consumption),
    1
  );

  const rankedZones = [...reportData].sort(
    (a, b) => b.consumption - a.consumption
  );

  if (loading) {
    return <p>Loading consumption reports...</p>;
  }

  if (error) {
    return <p className="error-message">{error}</p>;
  }

  return (
    <div className="enterprise-dashboard reports-page">

      {/* Page heading */}
      <section className="reports-hero">
        <div>
          <span className="reports-eyebrow">
            ENTERPRISE ANALYTICS
          </span>

          <h2>Consumption Intelligence</h2>

          <p>Monitor energy consumption and compare daily, weekly, and monthly usage across zones.</p>
        </div>

        <div className="reports-period">
          <label htmlFor="report-period">
            Reporting Period
          </label>

          <select
            id="report-period"
            value={period}
            onChange={(event) =>
              setPeriod(event.target.value as ConsumptionPeriod)
            }
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>
      </section>

      {/* KPI Cards */}
      <section className="reports-kpi-grid">

        <article className="report-kpi primary-kpi">
          <span className="kpi-icon">⚡</span>
          <p>Total Consumption</p>

          <h3>
            {totalConsumption.toLocaleString("en-IN")}
          </h3>

          <span className="kpi-unit">
            kWh · Selected period
          </span>
        </article>

        <article className="report-kpi">
          <span className="kpi-icon">↗</span>
          <p>Highest Consumption</p>

          <h3>{highestZone?.zoneName || "N/A"}</h3>

          <span className="kpi-unit">
            {highestZone
              ? `${highestZone.consumption.toLocaleString("en-IN")} kWh`
              : "No data available"}
          </span>
        </article>

        <article className="report-kpi">
          <span className="kpi-icon">↘</span>
          <p>Lowest Consumption</p>

          <h3>{lowestZone?.zoneName || "N/A"}</h3>

          <span className="kpi-unit">
            {lowestZone
              ? `${lowestZone.consumption.toLocaleString("en-IN")} kWh`
              : "No data available"}
          </span>
        </article>

        <article className="report-kpi">
          <span className="kpi-icon">▦</span>
          <p>Reporting Zones</p>

          <h3>{reportData.length}</h3>

          <span className="kpi-unit">
            Zones with consumption records
          </span>
        </article>

      </section>

      {/* Charts and Ranking */}
      <section className="reports-main-grid">

        {/* Consumption Comparison */}
        <article className="report-panel consumption-panel">

          <div className="report-panel-heading">
            <div>
              <span className="panel-eyebrow">
                PERFORMANCE OVERVIEW
              </span>

              <h3>Zone Consumption Analysis</h3>

              <p>Grouped comparison of daily, weekly, and monthly zone totals.</p>
            </div>

            <span className="chart-unit">kWh</span>
          </div>

          <div className="enterprise-chart reports-grouped-chart">
            {records.length === 0 ? (
              <p className="enterprise-chart-empty">No consumption records available.</p>
            ) : (
              <ResponsiveContainer width="100%" height={340}>
                <BarChart data={records} margin={{ top: 12, right: 18, left: 8, bottom: 8 }}>
                  <CartesianGrid stroke="#e9eef5" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="zoneName" tick={{ fill: "#64748b", fontSize: 11 }} />
                  <YAxis
                    width={72}
                    tick={{ fill: "#64748b", fontSize: 11 }}
                    tickFormatter={(value: number) => value.toLocaleString("en-IN")}
                  />
                  <Tooltip
                    formatter={(value) => [`${Number(value).toLocaleString("en-IN")} kWh`]}
                  />
                  <Legend />
                  <Bar dataKey="daily" name="Daily" fill="#3268d5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="weekly" name="Weekly" fill="#20a38a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="monthly" name="Monthly" fill="#8b5bd1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        {/* Zone Ranking */}
        <article className="report-panel ranking-panel">

          <div className="report-panel-heading">
            <div>
              <span className="panel-eyebrow">
                ZONE PERFORMANCE
              </span>

              <h3>Consumption Ranking</h3>

              <p>
                Zones ranked from highest to lowest consumption.
              </p>
            </div>
          </div>

          <div className="ranking-list">

            {rankedZones.map((item, index) => (
              <div
                className="ranking-item"
                key={item.zoneId}
              >
                <div className="ranking-number">
                  {index + 1}
                </div>

                <div className="ranking-details">
                  <strong>{item.zoneName}</strong>
                  <span>{item.zoneId}</span>
                </div>

                <strong className="ranking-value">
                  {item.consumption.toLocaleString("en-IN")}
                </strong>
              </div>
            ))}

            {rankedZones.length === 0 && (
              <p className="empty-state">
                No ranking data available.
              </p>
            )}

          </div>
        </article>

      </section>

      {/* Detailed Consumption Table */}
      <section className="report-panel report-table-panel">

        <div className="report-panel-heading">
          <div>
            <span className="panel-eyebrow">
              DETAILED BREAKDOWN
            </span>

            <h3>Zone Consumption Records</h3>

            <p>
              Detailed consumption figures for the selected period.
            </p>
          </div>

          <span className="record-count">
            {reportData.length} Records
          </span>
        </div>

        <DataTable
          data={rankedZones}
          getRowKey={(item) => item.zoneId}
          ariaLabel="Zone consumption records"
          scrollClassName="table-scroll"
          tableClassName="zones-table modern-report-table"
          hidePagination
          emptyTitle="No consumption records found"
          emptyDescription="There are no zone consumption records for this period."
          columns={[
            { id: "zone", header: "ZONE", render: (item) => <strong>{item.zoneName}</strong> },
            { id: "zone-id", header: "ZONE ID", render: (item) => item.zoneId },
            {
              id: "period",
              header: "PERIOD",
              render: () => <span className="period-tag">{period}</span>,
            },
            {
              id: "consumption",
              header: "CONSUMPTION",
              render: (item) => <strong>{item.consumption.toLocaleString("en-IN")} kWh</strong>,
            },
            {
              id: "performance",
              header: "PERFORMANCE",
              render: (item) => (
                <div className="table-performance-track">
                  <div style={{ width: `${(item.consumption / maxConsumption) * 100}%` }} />
                </div>
              ),
            },
          ]}
        />
      </section>

    </div>
  );
}

export default Reports;
