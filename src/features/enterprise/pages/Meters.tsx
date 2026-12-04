import { useEffect, useState, type FormEvent } from "react";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import {
  ErrorState,
  LoadingState,
  Modal,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import {
  getMeterCounts,
  getMetersPage,
  updateEnterpriseMeter,
  updateEnterpriseMeterStatus,
} from "../services/meterService";
import type { Meter } from "../types/meter";
import { getZones } from "../services/zoneService";
import type { Zone } from "../types/zone";

const METER_FILTER_KEYS = ["zoneId", "status"] as const;

function Meters() {
  const toast = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const { query, updateQuery: setQuery } = useUrlListQuery({
    defaultSort: "id",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: METER_FILTER_KEYS,
  });
  const [summary, setSummary] = useState<{
    total: number;
    active: number;
    inactive: number;
  } | null>(null);
  const [summaryError, setSummaryError] = useState("");
  const { items: meters, result, loading, error, reload } = useEnterprisePage(
    getMetersPage,
    query,
    "Unable to load meter information. Please try again.",
  );
  const [editingMeter, setEditingMeter] = useState<Meter | null>(null);
  const [editOwnerId, setEditOwnerId] = useState("");
  const [editZoneId, setEditZoneId] = useState("");
  const [editType, setEditType] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmMeter, setConfirmMeter] = useState<Meter | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const openEditMeter = (meter: Meter) => {
    setEditingMeter(meter);
    setEditOwnerId(meter.endUserId);
    setEditZoneId(meter.zoneId);
    setEditType(meter.type);
  };

  const handleSaveMeter = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMeter || savingEdit) return;
    setSavingEdit(true);
    try {
      await updateEnterpriseMeter(editingMeter.id, {
        ownerId: Number(editOwnerId),
        zoneId: Number(editZoneId),
        address: getZoneName(editZoneId),
        tariffCategory: editType.trim() || "Residential-A",
      });
      toast.success(`Meter ${editingMeter.meterNumber} updated.`);
      setEditingMeter(null);
      reload();
    } catch {
      toast.error("Failed to update meter. Ensure owner belongs to the selected zone.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmMeterStatus = async () => {
    if (!confirmMeter || updatingStatus) return;
    const nextStatus = confirmMeter.status === "Active" ? "Deactivated" : "Active";
    setUpdatingStatus(true);
    try {
      await updateEnterpriseMeterStatus(confirmMeter.id, nextStatus);
      toast.success(`Meter ${confirmMeter.meterNumber} updated.`);
      setConfirmMeter(null);
      reload();
    } catch {
      toast.error("Failed to update meter status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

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

        <div className="table-scroll">
          <table className="zones-table">
            <thead>
              <tr>
                <th>Meter ID</th>
                <th>Meter Number</th>
                <th>Meter Type</th>
                <th>Zone</th>
                <th>End User ID</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {meters.map((meter) => (
                <tr key={meter.id}>
                  <td>{meter.id}</td>
                  <td><strong>{meter.meterNumber}</strong></td>
                  <td>{meter.type}</td>
                  <td>{getZoneName(meter.zoneId)}</td>
                  <td>{meter.endUserId}</td>
                  <td>
                    <span className={`zone-status ${meter.status === "Active" ? "active" : "inactive"}`}>
                      {meter.status}
                    </span>
                  </td>
                  <td>
                    <div className="zone-actions">
                      <button type="button" onClick={() => openEditMeter(meter)}>Edit</button>
                      <button type="button" onClick={() => setConfirmMeter(meter)}>
                        {meter.status === "Active" ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {meters.length === 0 && (
                <tr><td colSpan={7} className="empty-state">No meters found matching your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>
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
      <Modal
        open={editingMeter !== null}
        title={`Edit Meter ${editingMeter?.meterNumber ?? ""}`}
        description="Update meter owner, zone, or tariff category."
        onClose={() => setEditingMeter(null)}
      >
        <form onSubmit={(e) => void handleSaveMeter(e)} className="zone-form-grid">
          <div className="form-field">
            <label>Owner ID</label>
            <input value={editOwnerId} onChange={(e) => setEditOwnerId(e.target.value)} required />
          </div>
          <div className="form-field">
            <label>Zone</label>
            <select value={editZoneId} onChange={(e) => setEditZoneId(e.target.value)} required>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </div>
          <div className="form-field full-width">
            <label>Tariff Category</label>
            <input value={editType} onChange={(e) => setEditType(e.target.value)} required />
          </div>
          <div className="zone-form-actions full-width">
            <button type="button" className="cancel-button" onClick={() => setEditingMeter(null)} disabled={savingEdit}>Cancel</button>
            <button type="submit" className="submit-zone-button" disabled={savingEdit}>{savingEdit ? "Saving..." : "Save Meter"}</button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirmMeter !== null}
        title={`${confirmMeter?.status === "Active" ? "Deactivate" : "Activate"} meter?`}
        description={`Confirm ${confirmMeter?.status === "Active" ? "deactivating" : "activating"} ${confirmMeter?.meterNumber ?? ""}?`}
        confirmLabel={confirmMeter?.status === "Active" ? "Deactivate" : "Activate"}
        loading={updatingStatus}
        tone={confirmMeter?.status === "Active" ? "danger" : "primary"}
        onCancel={() => setConfirmMeter(null)}
        onConfirm={() => void handleConfirmMeterStatus()}
      />
    </div>
  );
}

export default Meters;
