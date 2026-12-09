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
import {
  ErrorState,
  LoadingState,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import type {
  BillDayRecord,
  HourlyReadingRecord,
  MeterRecord,
} from "../../../shared/contracts/data";
import {
  aggregateDayHourly,
  aggregateMonthWeekly,
  aggregateWeekDaily,
  aggregateYearMonthly,
  type ChartRange,
} from "../../../shared/utils/readingCharts";
import { useAuth } from "../../auth/context/useAuth";
import {
  getCustomerDailyReadings,
  getCustomerHourlyReadings,
  getCustomerMeters,
} from "../services/endUserPortalService";

const CHART_RANGES: readonly ChartRange[] = ["Day", "Week", "Month", "Year"];

function MeterData() {
  const { user } = useAuth();
  const [meters, setMeters] = useState<MeterRecord[]>([]);
  const [dailyReadings, setDailyReadings] = useState<BillDayRecord[]>([]);
  const [hourlyReadings, setHourlyReadings] = useState<HourlyReadingRecord[]>([]);
  const [selectedMeterId, setSelectedMeterId] = useState("All");
  const [readingsPage, setReadingsPage] = useState(1);
  const [readingsPerPage, setReadingsPerPage] = useState(10);
  const [range, setRange] = useState<ChartRange>("Day");
  const [referenceDate, setReferenceDate] = useState("2026-12-01");
  const [startDate, setStartDate] = useState("2026-11-01");
  const [endDate, setEndDate] = useState("2026-12-01");
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const error = loadState?.userId === user?.id ? loadState?.error ?? "" : "";

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      getCustomerMeters(user.id),
      getCustomerDailyReadings(user.id),
      getCustomerHourlyReadings(user.id),
    ])
      .then(([metersRes, dailyRes, hourlyRes]) => {
        if (!active) return;
        setMeters(metersRes.data);
        setDailyReadings(dailyRes.data);
        setHourlyReadings(hourlyRes.data);

        const latestHourly = hourlyRes.data.length
          ? hourlyRes.data[hourlyRes.data.length - 1].timestamp.slice(0, 10)
          : "";
        if (dailyRes.data.length > 0) {
          const dates = dailyRes.data.map((r) => r.date).sort();
          const last = dates[dates.length - 1];
          const firstIdx = Math.max(0, dates.length - 30);
          setStartDate(dates[firstIdx]);
          setEndDate(latestHourly && latestHourly > last ? latestHourly : last);
          setReferenceDate(latestHourly || last);
        } else if (latestHourly) {
          setReferenceDate(latestHourly);
        }
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load meter readings.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load meter readings. Confirm the backend API is running.",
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

  const chartData = useMemo(() => {
    if (!user) return [];
    const filter = { customerId: user.id, meterId: selectedMeterId };
    if (range === "Day") {
      return aggregateDayHourly(hourlyReadings, referenceDate, filter);
    }
    if (range === "Week") {
      return aggregateWeekDaily(hourlyReadings, dailyReadings, referenceDate, filter);
    }
    if (range === "Month") {
      return aggregateMonthWeekly(
        hourlyReadings,
        dailyReadings,
        referenceDate.slice(0, 7),
        filter,
      );
    }
    return aggregateYearMonthly(
      hourlyReadings,
      dailyReadings,
      referenceDate.slice(0, 4),
      filter,
    );
  }, [dailyReadings, hourlyReadings, range, referenceDate, selectedMeterId, user]);

  const filteredReadings = useMemo(
    () =>
      dailyReadings
        .filter((item) => {
          if (selectedMeterId !== "All" && item.meterId !== selectedMeterId) {
            return false;
          }
          return item.date >= startDate && item.date <= endDate;
        })
        .sort((a, b) => a.date.localeCompare(b.date)),
    [dailyReadings, endDate, selectedMeterId, startDate],
  );

  const readingsPages = Math.max(
    1,
    Math.ceil(filteredReadings.length / readingsPerPage),
  );
  const visibleReadings = [...filteredReadings]
    .reverse()
    .slice((readingsPage - 1) * readingsPerPage, readingsPage * readingsPerPage);

  const totalConsumption = filteredReadings.reduce(
    (total, item) => total + item.units,
    0,
  );
  const chartTotal = chartData.reduce((sum, point) => sum + point.units, 0);

  if (loading) return <LoadingState label="Loading meter readings..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="meter-data-page">
      <div className="meter-data-header">
        <div>
          <h1>Meter Data</h1>
          <p>Monitor your electricity consumption across Day, Week, Month, and Year views.</p>
        </div>
      </div>

      <section className="meter-data-filters" style={{ flexWrap: "wrap", alignItems: "end" }}>
        {meters.length > 1 && (
          <div>
            <label htmlFor="meter-select">Meter</label>
            <select
              id="meter-select"
              value={selectedMeterId}
              onChange={(e) => {
                setSelectedMeterId(e.target.value);
                setReadingsPage(1);
              }}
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
          <label htmlFor="reference-date">Chart Reference Date</label>
          <input
            id="reference-date"
            type="date"
            value={referenceDate}
            onChange={(e) => setReferenceDate(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="start-date">Table Start Date</label>
          <input
            id="start-date"
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(e) => {
              setStartDate(e.target.value);
              setReadingsPage(1);
            }}
          />
        </div>

        <div>
          <label htmlFor="end-date">Table End Date</label>
          <input
            id="end-date"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(e) => {
              setEndDate(e.target.value);
              setReadingsPage(1);
            }}
          />
        </div>
      </section>

      <section className="meter-data-summary">
        <div>
          <p>Total ({range} Chart)</p>
          <h2>{chartTotal.toFixed(2)} kWh</h2>
        </div>
        <div>
          <p>Table Range Consumption ({filteredReadings.length} days)</p>
          <h2>{totalConsumption.toFixed(2)} kWh</h2>
        </div>
      </section>

      <section className="meter-chart-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <div>
            <h2>Electricity Consumption ({range})</h2>
            <p style={{ margin: 0 }}>
              {range === "Day" && `24 hourly readings for ${referenceDate}`}
              {range === "Week" && `7-day series ending ${referenceDate}`}
              {range === "Month" && `Weekly totals for ${referenceDate.slice(0, 7)}`}
              {range === "Year" && `Monthly totals for ${referenceDate.slice(0, 4)}`}
            </p>
          </div>

          <div role="tablist" aria-label="Chart granularity" style={{ display: "inline-flex", gap: "4px", background: "#f3f5f9", padding: "4px", borderRadius: "8px" }}>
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

        {chartData.length > 0 ? (
          <div className="meter-chart">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" />
                <YAxis />
                <Tooltip formatter={(value) => [`${value} kWh`, "Consumption"]} />
                <Line
                  type="monotone"
                  dataKey="units"
                  name="Consumption (kWh)"
                  stroke="#4268d5"
                  strokeWidth={2.5}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="meter-empty">No readings found for this period.</p>
        )}
      </section>

      <section className="meter-readings-card">
        <h2>Daily Meter Readings</h2>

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
                visibleReadings.map((item) => (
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
        <PaginationControls
          page={readingsPage}
          pages={readingsPages}
          total={filteredReadings.length}
          perPage={readingsPerPage}
          onPageChange={setReadingsPage}
          onPerPageChange={(size) => {
            setReadingsPerPage(size);
            setReadingsPage(1);
          }}
          itemLabel="daily readings"
        />
      </section>
    </div>
  );
}

export default MeterData;
