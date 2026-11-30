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
import { DataTable, EmptyState, ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import { getEndUserMeters, getEndUserReadings } from "../services/endUserService";
import type { EndUserMeter, EndUserReading } from "../types/endUser";

function MeterData() {
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [readings, setReadings] = useState<EndUserReading[]>([]);
  const [meters, setMeters] = useState<EndUserMeter[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [meterFilter, setMeterFilter] = useState("All");
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([customerId, retry]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== requestKey;
  const error = loadState?.key === requestKey ? loadState.error ?? "" : "";

  useEffect(() => {
    let active = true;
    if (!customerId) return () => { active = false; };

    Promise.all([
      getEndUserReadings(customerId),
      getEndUserMeters(customerId),
    ])
      .then(([readingResponse, meterResponse]) => {
        if (!active) return;
        setReadings(readingResponse.data);
        setMeters(meterResponse.data);
        setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load meter readings.", cause);
        if (active) {
          setLoadState({
            key: requestKey,
            error: "Unable to load your readings. Check whether JSON Server is running.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId, retry, requestKey]);

  const filteredReadings = useMemo(
    () => readings.filter((reading) =>
      (!startDate || reading.date >= startDate) &&
      (!endDate || reading.date <= endDate) &&
      (meterFilter === "All" || reading.meterId === meterFilter),
    ),
    [readings, startDate, endDate, meterFilter],
  );
  const totalConsumption = filteredReadings.reduce((total, item) => total + item.units, 0);
  const meterNumbers = new Map(meters.map((meter) => [meter.id, meter.meterNumber]));

  if (!customerId) {
    return (
      <div className="meter-data-page">
        <ErrorState
          title="Meter data unavailable"
          description="The signed-in demo account is not linked to a customer record."
        />
      </div>
    );
  }
  if (loading) return <LoadingState label="Loading your meter readings..." />;
  if (error) {
    return (
      <div className="meter-data-page">
        <ErrorState
          title="Meter data unavailable"
          description={error}
          onRetry={() => setRetry((current) => current + 1)}
        />
      </div>
    );
  }

  return (
    <div className="meter-data-page">
      <div className="meter-data-header">
        <div>
          <h1>Meter Data</h1>
          <p>Monitor your electricity consumption and meter readings.</p>
        </div>
      </div>

      <section className="meter-data-filters">
        <div>
          <label htmlFor="start-date">Start Date</label>
          <input
            id="start-date"
            type="date"
            value={startDate}
            max={endDate || undefined}
            onChange={(event) => setStartDate(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor="end-date">End Date</label>
          <input
            id="end-date"
            type="date"
            value={endDate}
            min={startDate || undefined}
            onChange={(event) => setEndDate(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor="meter-filter">Meter</label>
          <select
            id="meter-filter"
            value={meterFilter}
            onChange={(event) => setMeterFilter(event.target.value)}
          >
            <option value="All">All meters</option>
            {meters.map((meter) => (
              <option key={meter.id} value={meter.id}>{meter.meterNumber}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="meter-data-summary">
        <div>
          <p>Total Consumption</p>
          <h2>{totalConsumption.toLocaleString("en-IN", { maximumFractionDigits: 2 })} kWh</h2>
        </div>
        <div>
          <p>Number of Readings</p>
          <h2>{filteredReadings.length}</h2>
        </div>
      </section>

      <section className="meter-chart-card">
        <h2>Electricity Consumption</h2>
        <p>Daily consumption from your account’s recorded meter data.</p>
        {filteredReadings.length > 0 ? (
          <div className="meter-chart">
            <ResponsiveContainer width="100%" height={300}>
              <LineChart
                data={filteredReadings.map((reading) => ({
                  ...reading,
                  dateLabel: new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                  }),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="dateLabel" />
                <YAxis />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="units"
                  name="Consumption (kWh)"
                  stroke="#aa3bff"
                  strokeWidth={3}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState
            title="No readings in this range"
            description="Try a different date range or meter."
          />
        )}
      </section>

      <section className="meter-readings-card">
        <h2>Meter Readings</h2>
        <DataTable
          data={filteredReadings}
          getRowKey={(reading) => reading.id}
          ariaLabel="Meter readings"
          containerClassName="meter-table-container"
          tableClassName="meter-readings-table"
          emptyTitle="No readings available"
          emptyDescription="No readings are available for this selection."
          columns={[
            {
              id: "date",
              header: "Date",
              render: (reading) => new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
              }),
            },
            {
              id: "meter-number",
              header: "Meter Number",
              render: (reading) => meterNumbers.get(reading.meterId) ?? reading.meterId,
            },
            {
              id: "consumption",
              header: "Daily Consumption (kWh)",
              render: (reading) => reading.units.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
            },
          ]}
        />
      </section>
    </div>
  );
}

export default MeterData;
