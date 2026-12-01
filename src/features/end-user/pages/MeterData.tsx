import "./MeterData.css";
import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import type { BillDayRecord, MeterRecord } from "../../../shared/contracts/data";
import { useAuth } from "../../auth/context/useAuth";
import {
  getCustomerDailyReadings,
  getCustomerMeters,
} from "../services/endUserPortalService";

function MeterData() {
  const { user } = useAuth();
  const [meters, setMeters] = useState<MeterRecord[]>([]);
  const [readings, setReadings] = useState<BillDayRecord[]>([]);
  const [selectedMeterId, setSelectedMeterId] = useState("All");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2026-12-01");
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const error = loadState?.userId === user?.id ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([getCustomerMeters(user.id), getCustomerDailyReadings(user.id)])
      .then(([metersRes, readingsRes]) => {
        if (!active) return;
        setMeters(metersRes.data);
        setReadings(readingsRes.data);
        if (readingsRes.data.length > 0) {
          const dates = readingsRes.data.map((r) => r.date).sort();
          const last = dates[dates.length - 1];
          const firstIdx = Math.max(0, dates.length - 30);
          setStartDate(dates[firstIdx]);
          setEndDate(last);
        }
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load meter readings.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load meter readings. Confirm JSON Server is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  const meterNumberById = useMemo(
    () => new Map(meters.map((m) => [m.id, m.meterNumber])),
    [meters],
  );

  const filteredReadings = useMemo(
    () =>
      readings
        .filter((item) => {
          if (selectedMeterId !== "All" && item.meterId !== selectedMeterId) {
            return false;
          }
          return item.date >= startDate && item.date <= endDate;
        })
        .sort((a, b) => a.date.localeCompare(b.date)),
    [endDate, readings, selectedMeterId, startDate],
  );

  const totalConsumption = filteredReadings.reduce(
    (total, item) => total + item.units,
    0,
  );

  if (loading) return <LoadingState label="Loading meter readings..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="meter-data-page">
      <div className="meter-data-header">
        <div>
          <h1>Meter Data</h1>
          <p>Monitor your electricity consumption and daily meter readings.</p>
        </div>
      </div>

      <section className="meter-data-filters">
        {meters.length > 1 && (
          <div>
            <label htmlFor="meter-select">Meter</label>
            <select
              id="meter-select"
              value={selectedMeterId}
              onChange={(e) => setSelectedMeterId(e.target.value)}
            >
              <option value="All">All Meters</option>
              {meters.map((meter) => (
                <option key={meter.id} value={meter.id}>
                  {meter.meterNumber} ({meter.status})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="start-date">Start Date</label>
          <input
            id="start-date"
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="end-date">End Date</label>
          <input
            id="end-date"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
      </section>

      <section className="meter-data-summary">
        <div>
          <p>Total Consumption</p>
          <h2>{totalConsumption.toFixed(2)} kWh</h2>
        </div>
        <div>
          <p>Number of Readings</p>
          <h2>{filteredReadings.length}</h2>
        </div>
      </section>

      <section className="meter-chart-card">
        <h2>Electricity Consumption</h2>
        <p>Daily consumption recorded during the selected period.</p>

        {filteredReadings.length > 0 ? (
          <div className="meter-chart">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={filteredReadings}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" />
                <YAxis />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="units"
                  name="Consumption (kWh)"
                  stroke="#4268d5"
                  strokeWidth={2.5}
                  dot={false}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="meter-empty">No readings found for this date range.</p>
        )}
      </section>

      <section className="meter-readings-card">
        <h2>Meter Readings</h2>

        <div className="meter-table-container">
          <table className="meter-readings-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Meter</th>
                <th>Consumption (kWh)</th>
              </tr>
            </thead>
            <tbody>
              {filteredReadings.length > 0 ? (
                [...filteredReadings].reverse().slice(0, 50).map((item) => (
                  <tr key={item.id}>
                    <td>{item.date}</td>
                    <td>{meterNumberById.get(item.meterId) ?? item.meterId}</td>
                    <td>{item.units.toFixed(2)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3}>No readings available.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default MeterData;
