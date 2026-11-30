import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  DataTable,
  ErrorState,
  LoadingState,
  PaginationControls,
  SectionCard,
} from "../../../shared/components/SharedComponents";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import {
  getMeterCounts,
  getMetersPage,
} from "../services/meterService";
import type { EnterpriseListQuery } from "../services/listQuery";
import { getZones } from "../services/zoneService";
import { getZoneConsumptionComparison } from "../services/reportService";
import type { Zone } from "../types/zone";
import type { ZoneConsumptionComparison } from "../services/reportService";

function Meters() {
  const [zones, setZones] = useState<Zone[]>([]);
  const [query, setQuery] = useState<EnterpriseListQuery>({
    page: 1,
    perPage: 10,
    search: "",
    filters: { zoneId: "All", status: "All" },
    sort: "id",
    order: "asc",
  });
  const [summary, setSummary] = useState<{
    total: number;
    active: number;
    inactive: number;
  } | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const [consumptionByZone, setConsumptionByZone] = useState<ZoneConsumptionComparison[]>([]);
  const [consumptionError, setConsumptionError] = useState("");
  const { items: meters, result, loading, error } = useEnterprisePage(
    getMetersPage,
    query,
    "Unable to load meter information. Please try again.",
  );

  useEffect(() => {
    let active = true;
    getZones()
      .then((response) => {
        if (active) setZones(response.data);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setSummaryError("Unable to load zone filter options.");
      });
    getMeterCounts()
      .then((counts) => {
        if (active) setSummary(counts);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setSummaryError("Unable to load meter summary counts.");
      });
    getZoneConsumptionComparison()
      .then((records) => {
        if (active) setConsumptionByZone(records);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setConsumptionError("Unable to load consumption by zone.");
      });
    return () => {
      active = false;
    };
  }, []);

  const getZoneName = (zoneId: string) =>
    zones.find((zone) => zone.id === zoneId)?.name || zoneId;

  const setSort = (value: string) => {
    const [sort, order] = value.split("|");
    setQuery((current) => ({
      ...current,
      page: 1,
      sort,
      order: order === "desc" ? "desc" : "asc",
    }));
  };

  if (loading) return <LoadingState label="Loading meters..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="enterprise-dashboard">
      <div className="page-heading">
        <div>
          <h2>Meter Management</h2>
          <p>View and monitor meters across all distribution zones.</p>
        </div>
      </div>

      <section className="summary-grid">
        <div className="summary-card">
          <span>Total Meters</span>
          <h3>{summary?.total ?? "..."}</h3>
        </div>
        <div className="summary-card">
          <span>Active Meters</span>
          <h3>{summary?.active ?? "..."}</h3>
        </div>
        <div className="summary-card">
          <span>Inactive Meters</span>
          <h3>{summary?.inactive ?? "..."}</h3>
        </div>
      </section>
      {summaryError && (
        <ErrorState title="Meter summary unavailable" description={summaryError} />
      )}

      <SectionCard
        title="Monthly Consumption by Zone"
        description="Reported monthly energy consumption across distribution zones."
      >
        {consumptionError ? (
          <ErrorState title="Consumption chart unavailable" description={consumptionError} />
        ) : consumptionByZone.length === 0 ? (
          <p className="enterprise-chart-empty">No zone consumption records are available.</p>
        ) : (
          <div className="enterprise-chart">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={consumptionByZone} margin={{ top: 12, right: 20, left: 8, bottom: 8 }}>
                <CartesianGrid stroke="#e9eef5" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="zoneName" tick={{ fill: "#64748b", fontSize: 11 }} />
                <YAxis
                  width={72}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickFormatter={(value: number) => value.toLocaleString("en-IN")}
                />
                <Tooltip
                  formatter={(value) => [`${Number(value).toLocaleString("en-IN")} kWh`, "Monthly consumption"]}
                />
                <Bar dataKey="monthly" name="Monthly consumption" fill="#3268d5" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <section className="zones-table-card">
        <div className="zones-table-heading">
          <div>
            <h3>All Meters</h3>
            <p>Meter records from every distribution zone.</p>
          </div>
        </div>

        <div className="zones-toolbar">
          <input
            type="search"
            placeholder="Search by meter ID, number or user ID..."
            aria-label="Search meters"
            value={query.search ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              search: event.target.value,
            }))}
          />
          <select
            aria-label="Filter meters by zone"
            value={query.filters?.zoneId ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, zoneId: event.target.value },
            }))}
          >
            <option value="All">All Zones</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>{zone.name}</option>
            ))}
          </select>
          <select
            aria-label="Filter meters by status"
            value={query.filters?.status ?? "All"}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              filters: { ...current.filters, status: event.target.value },
            }))}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
          <select
            aria-label="Sort meters"
            value={`${query.sort}|${query.order}`}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="id|asc">Meter ID A to Z</option>
            <option value="id|desc">Meter ID Z to A</option>
            <option value="meterNumber|asc">Meter number A to Z</option>
            <option value="meterNumber|desc">Meter number Z to A</option>
            <option value="status|asc">Status A to Z</option>
            <option value="status|desc">Status Z to A</option>
          </select>
        </div>

        <DataTable
          data={meters}
          getRowKey={(meter) => meter.id}
          ariaLabel="Meters"
          scrollClassName="table-scroll"
          tableClassName="zones-table"
          hidePagination
          emptyTitle="No meters found"
          emptyDescription="No meters match the selected filters."
          columns={[
            { id: "meter-id", header: "Meter ID", render: (meter) => meter.id },
            { id: "meter-number", header: "Meter Number", render: (meter) => <strong>{meter.meterNumber}</strong> },
            { id: "meter-type", header: "Meter Type", render: (meter) => meter.type },
            { id: "zone", header: "Zone", render: (meter) => getZoneName(meter.zoneId) },
            { id: "end-user", header: "End User ID", render: (meter) => meter.endUserId },
            {
              id: "status",
              header: "Status",
              render: (meter) => (
                <span className={`zone-status ${meter.status === "Active" ? "active" : "inactive"}`}>
                  {meter.status}
                </span>
              ),
            },
          ]}
        />
        {result && (
          <PaginationControls
            page={query.page}
            pages={result.pages}
            total={result.items}
            perPage={query.perPage}
            itemLabel="meters"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
    </div>
  );
}

export default Meters;
