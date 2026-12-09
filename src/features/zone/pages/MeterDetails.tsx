import { useEffect, useState } from "react";
import { ArrowLeft, Gauge, MapPin } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { DataTable, PageHeader, StatusBadge, UsageChart } from "../components/ZoneShared";
import { getMeter, getMeterReadings } from "../services/zoneService";
import type { MeterReading, PaginatedResponse, ZoneMeter } from "../types/zone";

export default function MeterDetails() {
  const { meterId = "" } = useParams();
  const { query, setPage, setPerPage } = useUrlListQuery({
    defaultSort: "timestamp",
    defaultOrder: "desc",
    defaultPerPage: 10,
  });
  const [meter, setMeter] = useState<ZoneMeter | null>(null);
  const [readings, setReadings] = useState<MeterReading[]>([]);
  const [result, setResult] = useState<PaginatedResponse<MeterReading> | null>(null);
  const [loadState, setLoadState] = useState<{ meterId: string; error?: string } | null>(null);
  const loading = loadState?.meterId !== meterId;
  const error = loadState?.meterId === meterId ? loadState.error ?? "" : "";
  const readingKey = JSON.stringify([meterId, query.page, query.perPage]);
  const [readingLoadState, setReadingLoadState] = useState<{ key: string; error?: string } | null>(null);
  const readingsLoading = readingLoadState?.key !== readingKey;
  const readingsError = readingLoadState?.key === readingKey ? readingLoadState.error ?? "" : "";

  useEffect(() => {
    let active = true;
    getMeter(meterId)
      .then((meterResponse) => {
        if (!active) return;
        setMeter(meterResponse.data);
        setLoadState({ meterId });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setLoadState({ meterId, error: "Unable to load this meter. It may not belong to your assigned zone." });
      })
    return () => { active = false; };
  }, [meterId]);

  useEffect(() => {
    let active = true;
    getMeterReadings(meterId, query.page, query.perPage)
      .then(({ data }) => {
        if (!active) return;
        setReadings(data.data);
        setResult(data);
        setReadingLoadState({ key: readingKey });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setReadingLoadState({ key: readingKey, error: "Unable to load meter readings." });
      });
    return () => { active = false; };
  }, [meterId, query.page, query.perPage, readingKey]);

  return (
    <>
      <Link to={APP_ROUTES.zone.meters} className="zone-back-link"><ArrowLeft size={16} /> Back to meter management</Link>
      {error && <p className="zone-error" role="alert">{error}</p>}
      {loading && <div className="zone-page-loading">Loading meter details…</div>}
      {!loading && !error && !meter && <p className="zone-error" role="alert">Meter not found.</p>}
      {!loading && meter && (
        <>
          <PageHeader title={meter.id} subtitle={`Meter details · ${meter.ownerName} · your assigned zone`} actions={<StatusBadge value={meter.status} />} />
          <section className="zone-panel zone-detail-panel">
            <header className="zone-panel-heading"><div><h2>Meter information</h2><p>Registration and service details for this device.</p></div><Gauge size={19} /></header>
            <dl className="zone-detail-grid">
              <div><dt>Meter ID</dt><dd>{meter.id}</dd></div>
              <div><dt>Owner</dt><dd>{meter.ownerName}</dd></div>
              <div><dt>Installation address</dt><dd><MapPin size={14} /> {meter.address}</dd></div>
              <div><dt>Current status</dt><dd><StatusBadge value={meter.status} /></dd></div>
              <div><dt>Installation date</dt><dd>{new Date(meter.installedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</dd></div>
              <div><dt>Tariff category</dt><dd>{meter.tariffCategory}</dd></div>
              <div><dt>Last meter reading</dt><dd>{meter.lastReading.toLocaleString()} kWh</dd></div>
              <div><dt>Last synced</dt><dd>{new Date(meter.lastReadingAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</dd></div>
            </dl>
          </section>
          <UsageChart
            title="Meter consumption"
            subtitle={`Daily energy usage for ${meter.id}`}
            comparison={false}
            data={[...readings].reverse().map((reading) => ({
              label: new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
              value: reading.consumption,
            }))}
          />
          <section className="zone-panel">
            <div className="zone-panel-heading">
              <div><h2>Recent readings</h2><p>Latest smart meter readings and consumption.</p></div>
              <select className="zone-select" aria-label="Rows per page" value={query.perPage} onChange={(event) => setPerPage(Number(event.target.value))}>
                {[5, 10, 25].map((size) => <option key={size} value={size}>{size} per page</option>)}
              </select>
            </div>
            {readingsError && <p className="zone-error" role="alert">{readingsError}</p>}
            <DataTable
              rows={readings}
              rowKey={(reading) => reading.id}
              result={result}
              page={query.page}
              pageSize={query.perPage}
              onPageChange={setPage}
              loading={readingsLoading}
              columns={[
                { label: "READING DATE", render: (reading) => new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) },
                { label: "METER READING", render: (reading) => `${reading.reading.toLocaleString()} kWh` },
                { label: "CONSUMPTION", render: (reading) => <strong>{reading.consumption.toFixed(1)} kWh</strong> },
                { label: "NOTES", render: (reading) => <span className="zone-muted">{reading.note}</span> },
              ]}
            />
          </section>
        </>
      )}
    </>
  );
}
