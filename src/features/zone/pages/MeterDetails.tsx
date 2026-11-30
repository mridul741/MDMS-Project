import { useEffect, useState } from "react";
import { ArrowLeft, Gauge } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { DataTable, PageHeader, StatusBadge, UsageChart } from "../components/ZoneShared";
import { getMeter, getMeterReadings } from "../services/zoneService";
import type { MeterReading, PaginatedResponse, ZoneMeter } from "../types/zone";

export default function MeterDetails() {
  const { meterId = "" } = useParams();
  const [meter, setMeter] = useState<ZoneMeter | null>(null);
  const [readings, setReadings] = useState<MeterReading[]>([]);
  const [chartReadings, setChartReadings] = useState<MeterReading[]>([]);
  const [result, setResult] = useState<PaginatedResponse<MeterReading> | null>(null);
  const [page, setPage] = useState(1);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const validRange = (!from || !to || from <= to);
  const queryKey = JSON.stringify([meterId, page, from, to]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = validRange && loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";

  useEffect(() => {
    if (!validRange) return;
    let active = true;
    Promise.all([
      getMeter(meterId),
      getMeterReadings(meterId, page, 10, from || undefined, to || undefined),
    ])
      .then(([meterResponse, readingsResponse]) => {
        if (!active) return;
        setMeter(meterResponse.data);
        setReadings(readingsResponse.data.data);
        setChartReadings(readingsResponse.chartData);
        setResult(readingsResponse.data);
        setLoadState({ key: queryKey });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setLoadState({ key: queryKey, error: "Unable to load this meter. It may not belong to Mangalore Zone." });
      });
    return () => { active = false; };
  }, [from, meterId, page, queryKey, to, validRange]);

  return (
    <>
      <Link to={APP_ROUTES.zone.meters} className="zone-back-link"><ArrowLeft size={16} /> Back to meter management</Link>
      {error && <p className="zone-error" role="alert">{error}</p>}
      {!validRange && <p className="zone-field-error" role="alert">The end date must be on or after the start date.</p>}
      {loading && <div className="zone-page-loading">Loading meter details…</div>}
      {!loading && !error && !meter && <p className="zone-error" role="alert">Meter not found.</p>}
      {meter && (
        <>
          <PageHeader title={meter.meterNumber} subtitle={`Meter details · ${meter.ownerName} · Mangalore Zone`} actions={<StatusBadge value={meter.status} />} />
          <section className="zone-panel zone-detail-panel">
            <header className="zone-panel-heading"><div><h2>Meter information</h2><p>Registration and latest available consumption data.</p></div><Gauge size={19} /></header>
            <dl className="zone-detail-grid">
              <div><dt>Meter number</dt><dd>{meter.meterNumber}</dd></div>
              <div><dt>Record ID</dt><dd>{meter.id}</dd></div>
              <div><dt>Owner</dt><dd>{meter.ownerName}</dd></div>
              <div><dt>Meter type</dt><dd>{meter.meterType}</dd></div>
              <div><dt>Current status</dt><dd><StatusBadge value={meter.status} /></dd></div>
              <div><dt>Latest daily consumption</dt><dd>{meter.latestConsumption === null ? "No readings available" : `${meter.latestConsumption.toFixed(2)} kWh`}</dd></div>
              <div><dt>Latest reading date</dt><dd>{meter.latestReadingDate ?? "No readings available"}</dd></div>
            </dl>
          </section>
          <UsageChart
            title="Meter consumption"
            subtitle={`Daily energy usage for ${meter.meterNumber}`}
            comparison={false}
            data={[...chartReadings].reverse().map((reading) => ({
              label: new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
              value: reading.consumption,
            }))}
          />
          <section className="zone-panel">
            <div className="zone-panel-heading"><div><h2>Consumption readings</h2><p>Daily consumption aggregated from actual meter data.</p></div><span className="zone-muted">{result?.items ?? 0} records</span></div>
            <div className="zone-report-filters">
              <label>From date<input type="date" value={from} max={to || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
              <label>To date<input type="date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
            </div>
            <DataTable
              rows={readings}
              rowKey={(reading) => reading.id}
              result={result}
              page={page}
              onPageChange={setPage}
              loading={loading}
              columns={[
                { label: "READING DATE", render: (reading) => new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) },
                { label: "SOURCE", render: (reading) => <span className="zone-muted">{reading.source}</span> },
                { label: "CONSUMPTION", render: (reading) => <strong>{reading.consumption.toFixed(2)} kWh</strong> },
              ]}
            />
          </section>
        </>
      )}
    </>
  );
}
