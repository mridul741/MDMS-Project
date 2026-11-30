import { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, FileChartColumn } from "lucide-react";
import { DataTable, PageHeader, UsageChart } from "../components/ZoneShared";
import { getLatestReadingDate, getMeters, getReportReadings } from "../services/zoneService";
import type { MeterReading, PaginatedResponse, ZoneMeter } from "../types/zone";

function subtractDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() - days);
  return result.toISOString().slice(0, 10);
}

export default function Reports() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [meterId, setMeterId] = useState("All");
  const [page, setPage] = useState(1);
  const [meters, setMeters] = useState<ZoneMeter[]>([]);
  const [readings, setReadings] = useState<MeterReading[]>([]);
  const [chartReadings, setChartReadings] = useState<MeterReading[]>([]);
  const [result, setResult] = useState<PaginatedResponse<MeterReading> | null>(null);
  const [totalConsumption, setTotalConsumption] = useState(0);
  const [meterLoadError, setMeterLoadError] = useState("");
  const validRange = Boolean(from && to && from <= to);
  const queryKey = JSON.stringify([page, from, to, meterId]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = validRange && loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [generated, setGenerated] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      getMeters({ page: 1, perPage: 100 }),
      getLatestReadingDate(),
    ])
      .then(([meterResponse, dateResponse]) => {
        if (!active) return;
        setMeters(meterResponse.data.data);
        const latest = dateResponse.data;
        if (latest) {
          setTo(latest);
          setFrom(subtractDays(latest, 6));
        }
        setMeterLoadError("");
      })
      .catch((cause: unknown) => {
        console.error("Unable to load report filters.", cause);
        if (active) setMeterLoadError("Unable to load report filters. Confirm JSON Server is running.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!validRange) return;
    let active = true;
    getReportReadings({ page, perPage: 10, from, to, meterId })
      .then((response) => {
        if (!active) return;
        setReadings(response.data.data);
        setChartReadings(response.chartData);
        setTotalConsumption(response.totalConsumption);
        setResult(response.data);
        setLoadState({ key: queryKey });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setLoadState({ key: queryKey, error: "Unable to load report readings. Confirm JSON Server is running." });
      });
    return () => { active = false; };
  }, [from, to, meterId, page, queryKey, validRange]);

  const visibleReadings = validRange ? readings : [];
  const visibleResult = validRange ? result : null;

  return (
    <>
      <PageHeader title="Reports & Analytics" subtitle="Analyse actual electricity consumption and meter performance across your zone." />
      {error && <p className="zone-error" role="alert">{error}</p>}
      {meterLoadError && <p className="zone-error" role="alert">{meterLoadError}</p>}
      <section className="zone-report-filters">
        <label>From date<input type="date" value={from} max={to || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); setGenerated(false); }} /></label>
        <label>To date<input type="date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); setGenerated(false); }} /></label>
        <label>Meter<select className="zone-select" value={meterId} onChange={(event) => { setMeterId(event.target.value); setPage(1); setGenerated(false); }}><option value="All">All meters</option>{meters.map((meter) => <option key={meter.id} value={meter.id}>{meter.meterNumber} · {meter.ownerName}</option>)}</select></label>
        <button type="button" className="zone-button" disabled={!validRange || loading} onClick={() => setGenerated(true)}><FileChartColumn size={17} /> Generate report</button>
      </section>
      {!validRange && <p className="zone-field-error">Choose a valid date range. The end date must be on or after the start date.</p>}
      {generated && <div className="zone-inline-message"><CheckCircle2 size={17} /> Report preview generated for {from} to {to}. No file was created.</div>}
      <div className="zone-report-summary">
        <article><span>{meterId === "All" ? "Readings in range" : "Meter readings in range"}</span><strong>{visibleResult?.items ?? 0}</strong></article>
        <article><span>Total consumption in range</span><strong>{validRange ? totalConsumption.toFixed(2) : "0.00"} <small>kWh</small></strong></article>
        <article><span>Selected period</span><strong>{validRange ? Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1 : 0} <small>days</small></strong></article>
      </div>
      <UsageChart
        title="Energy consumption trend"
        subtitle={`Mangalore Zone · ${meterId === "All" ? "All meters" : meters.find((meter) => meter.id === meterId)?.meterNumber ?? meterId} · ${from} to ${to}`}
        comparison={false}
        data={chartReadings.map((reading) => ({
          label: new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
          value: reading.consumption,
        })).reverse()}
      />
      <section className="zone-panel">
        <div className="zone-panel-heading"><div><h2>Consumption summary</h2><p>Actual daily consumption records in the selected period.</p></div><span className="zone-muted"><CalendarDays size={14} /> {from} – {to}</span></div>
        <DataTable
          rows={visibleReadings}
          rowKey={(reading) => reading.id}
          result={visibleResult}
          page={page}
          onPageChange={setPage}
          loading={loading}
          columns={[
            { label: "METER ID", render: (reading) => <span className="zone-id">{meters.find((meter) => meter.id === reading.meterId)?.meterNumber ?? reading.meterId}</span> },
            { label: "READING DATE", render: (reading) => new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) },
            { label: "SOURCE", render: (reading) => <span className="zone-muted">{reading.source}</span> },
            { label: "CONSUMPTION", render: (reading) => <strong>{reading.consumption.toFixed(2)} kWh</strong> },
          ]}
        />
      </section>
    </>
  );
}
