import { useEffect, useState } from "react";
import { CalendarDays, CheckCircle2, Download, FileChartColumn, FileDown } from "lucide-react";
import { useToast } from "../../../shared/components/useToast";
import { exportToCsv } from "../../../shared/utils/csvUtils";
import { exportZoneReportPdf } from "../../../shared/utils/pdfUtils";
import { getStoredUser } from "../../auth/services/authLogic";
import { DataTable, PageHeader, UsageChart } from "../components/ZoneShared";
import { getFilteredReportReadings, getMeters } from "../services/zoneService";
import type { MeterReading, PaginatedResponse, ZoneMeter } from "../types/zone";
import { logAudit } from "../../../shared/audit/logAudit";

export default function Reports() {
  const toast = useToast();
  const [from, setFrom] = useState("2026-11-18");
  const [to, setTo] = useState("2026-11-24");
  const [meterId, setMeterId] = useState("All");
  const [page, setPage] = useState(1);
  const [meters, setMeters] = useState<ZoneMeter[]>([]);
  const [readingState, setReadingState] = useState<{ key: string; rows: MeterReading[] } | null>(null);
  const [meterLoadError, setMeterLoadError] = useState("");
  const validRange = Boolean(from && to && from <= to);
  const queryKey = JSON.stringify([from, to, meterId]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = validRange && loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [generated, setGenerated] = useState(false);
  const [exporting, setExporting] = useState(false);
  const pageSize = 10;

  useEffect(() => {
    let active = true;
    getMeters({ page: 1, perPage: 100 })
      .then(({ data }) => { if (active) setMeters(data.data); })
      .catch((cause: unknown) => {
        console.error("Unable to load meter filter options.", cause);
        if (active) setMeterLoadError("Unable to load meter filter options.");
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!validRange) return;
    let active = true;
    getFilteredReportReadings({ from, to, meterId })
      .then((rows) => {
        if (!active) return;
        setReadingState({ key: queryKey, rows });
        setLoadState({ key: queryKey });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setLoadState({ key: queryKey, error: "Unable to load report readings. Confirm the backend API is running." });
      })
    return () => { active = false; };
  }, [from, to, meterId, queryKey, validRange]);

  const allReadings = readingState?.key === queryKey ? readingState.rows : [];
  const pageCount = Math.max(1, Math.ceil(allReadings.length / pageSize));
  const pageStart = (page - 1) * pageSize;
  const visibleReadings = validRange ? allReadings.slice(pageStart, pageStart + pageSize) : [];
  const visibleResult: PaginatedResponse<MeterReading> | null = validRange
    ? {
        data: visibleReadings,
        first: allReadings.length ? 1 : 0,
        last: pageCount,
        next: page < pageCount ? page + 1 : null,
        pages: pageCount,
        prev: page > 1 ? page - 1 : null,
        items: allReadings.length,
      }
    : null;
  const pageConsumption = visibleReadings.reduce((total, reading) => total + reading.consumption, 0);

  const handleExportCsv = async () => {
    if (!validRange || exporting) return;
    setExporting(true);
    try {
      exportToCsv(
        `zone-report-${from}-to-${to}.csv`,
        [
          { header: "Meter ID", accessor: (r) => r.meterId },
          { header: "Date", accessor: (r) => r.date },
          { header: "Reading (kWh)", accessor: (r) => r.reading },
          { header: "Consumption (kWh)", accessor: (r) => r.consumption },
        ],
        allReadings,
      );
      toast.success(`Exported ${allReadings.length} report row(s) to CSV.`);
      void logAudit({
        action: "EXPORT",
        resourceType: "ZoneReport",
        resourceId: `${from}..${to}`,
        description: `Exported zone consumption report (${from} to ${to}) to CSV, ${allReadings.length} rows`,
        metadata: { format: "csv", rows: allReadings.length, from, to, meter: meterId },
      });
    } catch (cause) {
      console.error("Unable to export zone report CSV.", cause);
      toast.error("Failed to export the zone report to CSV.");
      void logAudit({
        action: "EXPORT",
        resourceType: "ZoneReport",
        resourceId: `${from}..${to}`,
        description: "Zone consumption report CSV export failed",
        result: "FAILURE",
        metadata: { format: "csv", from, to, meter: meterId },
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportPdf = async () => {
    if (!validRange || exporting) return;
    setExporting(true);
    try {
      const totalKwh = allReadings.reduce((sum, row) => sum + row.consumption, 0);
      exportZoneReportPdf({
        zoneName: getStoredUser()?.zoneName ?? "Assigned Zone",
        from,
        to,
        meterLabel: meterId === "All" ? "All meters" : meterId,
        totalKwh,
        rows: allReadings.map((row) => ({
          timestamp: row.date,
          meterId: row.meterId,
          usage: row.consumption,
          status: row.note || "Recorded",
        })),
      });
      toast.success("Zone report PDF downloaded.");
      void logAudit({
        action: "EXPORT",
        resourceType: "ZoneReport",
        resourceId: `${from}..${to}`,
        description: `Exported zone consumption report (${from} to ${to}) to PDF, ${allReadings.length} rows`,
        metadata: { format: "pdf", rows: allReadings.length, from, to, meter: meterId, totalKwh },
      });
    } catch (cause) {
      console.error("Unable to export zone report PDF.", cause);
      toast.error("Failed to export the zone report to PDF.");
      void logAudit({
        action: "EXPORT",
        resourceType: "ZoneReport",
        resourceId: `${from}..${to}`,
        description: "Zone consumption report PDF export failed",
        result: "FAILURE",
        metadata: { format: "pdf", from, to, meter: meterId },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader title="Reports & Analytics" subtitle="Analyse electricity consumption and meter performance across your zone." />
      {error && <p className="zone-error" role="alert">{error}</p>}
      {meterLoadError && <p className="zone-error" role="alert">{meterLoadError}</p>}
      <section className="zone-report-filters">
        <label>From date<input type="date" value={from} max={to || undefined} onChange={(event) => { setFrom(event.target.value); setPage(1); setGenerated(false); }} /></label>
        <label>To date<input type="date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); setGenerated(false); }} /></label>
        <label>Meter<select className="zone-select" value={meterId} onChange={(event) => { setMeterId(event.target.value); setPage(1); setGenerated(false); }}><option value="All">All meters</option>{meters.map((meter) => <option key={meter.id} value={meter.id}>{meter.id} · {meter.ownerName}</option>)}</select></label>
        <button type="button" className="zone-button" disabled={!validRange} onClick={() => setGenerated(true)}><FileChartColumn size={17} /> Generate report</button>
        <button type="button" className="zone-button zone-button-outline" disabled={!validRange || exporting} onClick={() => void handleExportCsv()}><Download size={16} /> {exporting ? "Exporting..." : "Export CSV"}</button>
        <button type="button" className="zone-button zone-button-outline" disabled={!validRange || exporting} onClick={() => void handleExportPdf()}><FileDown size={16} /> {exporting ? "Exporting..." : "Download PDF"}</button>
      </section>
      {!validRange && <p className="zone-field-error">Choose a valid date range. The end date must be on or after the start date.</p>}
      {generated && <div className="zone-inline-message"><CheckCircle2 size={17} /> Report generated for {from} to {to}. Use Export CSV or Download PDF to save locally.</div>}
      <div className="zone-report-summary">
        <article><span>{meterId === "All" ? "Readings in range" : "Meter readings in range"}</span><strong>{visibleResult?.items ?? 0}</strong></article>
        <article><span>Consumption on this page</span><strong>{pageConsumption.toFixed(1)} <small>kWh</small></strong></article>
        <article><span>Selected period</span><strong>{validRange ? Math.floor((Date.parse(to) - Date.parse(from)) / 86400000) + 1 : 0} <small>days</small></strong></article>
      </div>
      <UsageChart
        title="Energy consumption trend"
        subtitle={`your assigned zone · ${meterId === "All" ? "All meters" : meterId} · ${from} to ${to}`}
        comparison={false}
        data={allReadings.map((reading) => ({
          label: new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
          value: reading.consumption,
        }))}
      />
      <section className="zone-panel">
        <div className="zone-panel-heading"><div><h2>Consumption summary</h2><p>Reading-level detail for the selected period.</p></div><span className="zone-muted"><CalendarDays size={14} /> {from} – {to}</span></div>
        <DataTable
          rows={visibleReadings}
          rowKey={(reading) => reading.id}
          result={visibleResult}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          loading={loading}
          columns={[
            { label: "METER ID", render: (reading) => <span className="zone-id">{reading.meterId}</span> },
            { label: "READING DATE", render: (reading) => new Date(`${reading.date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) },
            { label: "METER READING", render: (reading) => `${reading.reading.toLocaleString()} kWh` },
            { label: "CONSUMPTION", render: (reading) => <strong>{reading.consumption.toFixed(1)} kWh</strong> },
            { label: "NOTES", render: (reading) => <span className="zone-muted">{reading.note}</span> },
          ]}
        />
      </section>
    </>
  );
}
