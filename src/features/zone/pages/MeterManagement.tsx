import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Download, Eye, Gauge, MoreHorizontal, Pencil, Plus, Power, Upload } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { exportToCsv } from "../../../shared/utils/csvUtils";
import { CsvImportModal } from "../components/CsvImportModal";
import { DataTable, Modal, PageHeader, SearchField, StatusBadge } from "../components/ZoneShared";
import {
  bulkDeactivateMeters,
  createMeter,
  getFilteredMetersForExport,
  getMeters,
  getUsers,
  updateMeter,
  updateMeterStatus,
} from "../services/zoneService";
import type { PaginatedResponse, ZoneMeter, ZoneUser } from "../types/zone";
import { logAudit } from "../../../shared/audit/logAudit";

type FormMode = "add" | ZoneMeter | null;
type MeterFormValues = {
  id: string;
  ownerId: string;
  address: string;
  tariffCategory: string;
};

const initialValues: MeterFormValues = {
  id: "",
  ownerId: "",
  address: "",
  tariffCategory: "Residential",
};

const METER_FILTER_KEYS = ["status"] as const;

export default function MeterManagement() {
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState<FormMode>(() => searchParams.get("add") === "true" ? "add" : null);
  const { query, setPage, setSearch, setFilter, setSort, setPerPage } = useUrlListQuery({
    defaultSort: "id",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: METER_FILTER_KEYS,
  });
  const search = query.search ?? "";
  const status = query.filters?.status ?? "All";
  const page = query.page;
  const [refreshTick, setRefreshTick] = useState(0);
  const [rows, setRows] = useState<ZoneMeter[]>([]);
  const [result, setResult] = useState<PaginatedResponse<ZoneMeter> | null>(null);
  const [customers, setCustomers] = useState<ZoneUser[]>([]);
  const [customerError, setCustomerError] = useState("");
  const queryKey = JSON.stringify([page, query.perPage, search, status, query.sort, query.order, refreshTick]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [confirm, setConfirm] = useState<ZoneMeter | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [selectedNumericIds, setSelectedNumericIds] = useState<string[]>([]);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    getMeters({
      page,
      perPage: query.perPage,
      search,
      status,
      sort: query.sort,
      order: query.order,
    })
      .then(({ data }) => {
        if (!active) return;
        setRows(data.data);
        setResult(data);
        setLoadState({ key: queryKey });
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setLoadState({ key: queryKey, error: "Unable to load meters. Confirm the backend API is running." });
      });
    return () => { active = false; };
  }, [page, query.perPage, query.sort, query.order, queryKey, search, status]);

  useEffect(() => {
    let active = true;
    getUsers({ page: 1, perPage: 100 })
      .then(({ data }) => {
        if (!active) return;
        setCustomers(data.data);
        setCustomerError("");
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customers for the meter form.", cause);
        if (active) setCustomerError("Customer options could not be loaded.");
      });
    return () => { active = false; };
  }, []);

  const closeForm = () => setForm(null);

  const handleConfirmStatus = async () => {
    if (!confirm || updatingStatus) return;
    const targetId = confirm.numericId ?? confirm.id;
    const nextStatus = confirm.status === "Active" ? "Deactivated" : "Active";
    setUpdatingStatus(true);
    try {
      await updateMeterStatus(targetId, nextStatus);
      toast.success(`Meter ${confirm.id} ${nextStatus === "Active" ? "activated" : "deactivated"}.`);
      setConfirm(null);
      setRefreshTick((t) => t + 1);
    } catch (cause) {
      console.error("Unable to update meter status.", cause);
      toast.error("Failed to update meter status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const rowNumericIds = rows.map((m) => m.numericId ?? m.id);
  const allCurrentSelected =
    rowNumericIds.length > 0 && rowNumericIds.every((id) => selectedNumericIds.includes(id));

  const toggleSelectAll = () => {
    if (allCurrentSelected) {
      setSelectedNumericIds((prev) => prev.filter((id) => !rowNumericIds.includes(id)));
    } else {
      setSelectedNumericIds((prev) => Array.from(new Set([...prev, ...rowNumericIds])));
    }
  };

  const toggleRowSelection = (numericId: string) => {
    setSelectedNumericIds((prev) =>
      prev.includes(numericId) ? prev.filter((id) => id !== numericId) : [...prev, numericId],
    );
  };

  const handleBulkDeactivate = async () => {
    if (selectedNumericIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const numericIds = selectedNumericIds
        .map((id) => Number(id))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (numericIds.length === 0) {
        toast.error("No valid meter IDs are selected.");
        return;
      }

      const res = await bulkDeactivateMeters(numericIds);
      const failures = res.data.outcomes.filter((outcome) => !outcome.success);
      if (failures.length > 0) {
        const failureSummary = failures
          .slice(0, 2)
          .map((outcome) => `${outcome.identifier}: ${outcome.message}`)
          .join("; ");
        const remaining = failures.length > 2 ? `; and ${failures.length - 2} more` : "";
        toast.error(
          `Deactivated ${res.data.succeededCount} of ${res.data.requestedCount} meter(s). ${failureSummary}${remaining}`,
        );
        setSelectedNumericIds(failures.map((outcome) => String(outcome.id)));
      } else {
        toast.success(`Deactivated ${res.data.succeededCount} meter(s).`);
        setSelectedNumericIds([]);
      }
      setBulkConfirmOpen(false);
      setRefreshTick((t) => t + 1);
    } catch (cause) {
      console.error("Bulk deactivate failed.", cause);
      toast.error("Failed to bulk deactivate selected meters.");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const filtered = await getFilteredMetersForExport({ search, status });
      exportToCsv(
        "zone-meters.csv",
        [
          { header: "Meter ID", accessor: (m) => m.id },
          { header: "Owner", accessor: (m) => m.ownerName },
          { header: "Owner ID", accessor: (m) => m.ownerId },
          { header: "Zone ID", accessor: (m) => m.zoneId },
          { header: "Tariff", accessor: (m) => m.tariffCategory },
          { header: "Status", accessor: (m) => m.status },
        ],
        filtered,
      );
      toast.success(`Exported ${filtered.length} meter(s) to CSV.`);
      void logAudit({
        action: "EXPORT",
        resourceType: "Meters",
        description: `Exported ${filtered.length} zone meters to CSV`,
        metadata: { format: "csv", rows: filtered.length, search, status },
      });
    } catch (cause) {
      console.error("Export failed.", cause);
      toast.error("Failed to export meters CSV.");
      void logAudit({
        action: "EXPORT",
        resourceType: "Meters",
        description: "Zone meters CSV export failed",
        result: "FAILURE",
        metadata: { format: "csv", search, status },
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Meter Management"
        subtitle="Monitor and manage the smart meters assigned to your assigned zone."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="zone-button zone-button-outline"
              disabled={selectedNumericIds.length === 0}
              onClick={() => setBulkConfirmOpen(true)}
            >
              <Power size={16} /> Deactivate selected ({selectedNumericIds.length})
            </button>
            <button
              type="button"
              className="zone-button zone-button-outline"
              onClick={() => setImportOpen(true)}
            >
              <Upload size={16} /> Import CSV
            </button>
            <button
              type="button"
              className="zone-button zone-button-outline"
              disabled={exporting}
              onClick={() => void handleExportCsv()}
            >
              <Download size={16} /> {exporting ? "Exporting..." : "Export CSV"}
            </button>
            <button type="button" className="zone-button" onClick={() => setForm("add")}>
              <Plus size={17} /> Add meter
            </button>
          </div>
        }
      />
      {error && <p className="zone-error" role="alert">{error}</p>}
      <section className="zone-panel">
        <div className="zone-table-toolbar">
          <div><h2>Smart meters <span className="zone-count-badge">{result?.items ?? "—"} total</span></h2><p><Gauge size={13} /> your assigned zone</p></div>
          <div className="zone-table-filters">
            <SearchField value={search} onChange={setSearch} placeholder="Search meter ID or owner..." />
            <select className="zone-select" aria-label="Filter meter status" value={status} onChange={(event) => setFilter("status", event.target.value)}>
              <option value="All">All statuses</option><option>Active</option><option>Deactivated</option>
            </select>
            <select
              className="zone-select"
              aria-label="Sort meters"
              value={`${query.sort}|${query.order}`}
              onChange={(event) => {
                const [sort, order] = event.target.value.split("|");
                setSort(sort, order === "desc" ? "desc" : "asc");
              }}
            >
              <option value="id|asc">Meter ID (A–Z)</option>
              <option value="id|desc">Meter ID (Z–A)</option>
              <option value="status|asc">Status (A–Z)</option>
              <option value="status|desc">Status (Z–A)</option>
              <option value="lastReading|desc">Highest reading</option>
              <option value="lastReading|asc">Lowest reading</option>
            </select>
            <select
              className="zone-select"
              aria-label="Rows per page"
              value={query.perPage}
              onChange={(event) => setPerPage(Number(event.target.value))}
            >
              {[5, 10, 25, 50].map((size) => <option key={size} value={size}>{size} per page</option>)}
            </select>
          </div>
        </div>
        <DataTable
          rows={rows}
          rowKey={(meter) => meter.id}
          result={result}
          page={page}
          pageSize={query.perPage}
          onPageChange={setPage}
          loading={loading}
          columns={[
            {
              label: (
                <input
                  type="checkbox"
                  aria-label="Select all meters on page"
                  checked={allCurrentSelected}
                  onChange={toggleSelectAll}
                />
              ) as unknown as string,
              render: (meter) => {
                const nid = meter.numericId ?? meter.id;
                return (
                  <input
                    type="checkbox"
                    aria-label={`Select meter ${meter.id}`}
                    checked={selectedNumericIds.includes(nid)}
                    onChange={() => toggleRowSelection(nid)}
                  />
                );
              },
            },
            { label: "METER ID", render: (meter) => <Link className="zone-meter-link" to={`/zone/meters/${meter.id}`}><Gauge size={16} /> {meter.id}</Link> },
            { label: "OWNER", render: (meter) => <div className="zone-person-cell"><span className="zone-small-avatar">{meter.ownerName.split(" ").map((part) => part[0]).join("")}</span><span><strong>{meter.ownerName}</strong><small>{meter.ownerId}</small></span></div> },
            { label: "STATUS", render: (meter) => <StatusBadge value={meter.status} /> },
            { label: "LAST READING", render: (meter) => <div><strong>{meter.lastReading.toLocaleString()} <span className="zone-muted">kWh</span></strong><small className="zone-cell-subtitle">{new Date(meter.lastReadingAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</small></div> },
            { label: "ACTIONS", render: (meter) => (
              <details className="zone-row-menu">
                <summary aria-label={`Actions for ${meter.id}`}><MoreHorizontal size={19} /></summary>
                <div>
                  <Link to={`/zone/meters/${meter.id}`}><Eye size={15} /> View details</Link>
                  <button type="button" onClick={() => setForm(meter)}><Pencil size={15} /> Edit details</button>
                  <button type="button" onClick={() => setConfirm(meter)}><Power size={15} /> {meter.status === "Active" ? "Deactivate" : "Activate"}</button>
                </div>
              </details>
            ) },
          ]}
        />
      </section>
      <MeterForm
        key={form === null ? "closed" : form === "add" ? "add" : form.id}
        mode={form}
        customers={customers}
        customerError={customerError}
        onClose={closeForm}
        onSaved={(msg) => {
          setForm(null);
          toast.success(msg);
          setRefreshTick((t) => t + 1);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={`${confirm?.status === "Active" ? "Deactivate" : "Activate"} meter?`}
        description={`Confirm ${confirm?.status === "Active" ? "deactivating" : "activating"} meter ${confirm?.id ?? ""}?`}
        confirmLabel={confirm?.status === "Active" ? "Deactivate" : "Activate"}
        loading={updatingStatus}
        tone={confirm?.status === "Active" ? "danger" : "primary"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
      <ConfirmDialog
        open={bulkConfirmOpen}
        title="Bulk deactivate selected meters?"
        description={`This will deactivate ${selectedNumericIds.length} selected meter(s).`}
        confirmLabel="Deactivate all"
        loading={bulkBusy}
        tone="danger"
        onCancel={() => setBulkConfirmOpen(false)}
        onConfirm={() => void handleBulkDeactivate()}
      />
      <CsvImportModal
        kind="meters"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => setRefreshTick((t) => t + 1)}
      />
    </>
  );
}

function MeterForm({
  mode,
  customers,
  customerError,
  onClose,
  onSaved,
}: {
  mode: FormMode;
  customers: ZoneUser[];
  customerError: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const toast = useToast();
  const edit = mode !== null && mode !== "add";
  const initial = edit && mode
    ? {
        id: mode.id,
        ownerId: mode.ownerId,
        address: mode.address,
        tariffCategory: mode.tariffCategory,
      }
    : initialValues;
  const [values, setValues] = useState<MeterFormValues>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSubmitError("");
    const next: Record<string, string> = {};
    if (!edit && !values.id.trim()) next.id = "Meter number is required.";
    if (!values.ownerId.trim()) next.ownerId = "Select a customer owner.";
    if (!values.address.trim()) next.address = "Installation address is required.";
    if (!values.tariffCategory.trim()) next.tariffCategory = "Tariff category is required.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      if (edit && mode) {
        await updateMeter(mode.numericId ?? mode.id, {
          ownerId: Number(values.ownerId),
          address: values.address.trim(),
          tariffCategory: values.tariffCategory.trim(),
        });
        onSaved(`Meter ${mode.id} updated.`);
      } else {
        await createMeter({
          meterNumber: values.id.trim(),
          ownerId: Number(values.ownerId),
          address: values.address.trim(),
          tariffCategory: values.tariffCategory.trim(),
        });
        onSaved(`Meter ${values.id.trim()} created.`);
      }
    } catch (cause) {
      const msg = axios.isAxiosError(cause)
        ? ((cause.response?.data as { detail?: string; message?: string } | undefined)?.detail ??
          (cause.response?.data as { message?: string } | undefined)?.message ??
          "Failed to save meter.")
        : "Failed to save meter.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={edit ? "Edit meter" : "Add meter"} description="Save meter information to PostgreSQL." open={mode !== null} onClose={onClose}>
      <form className="zone-form" noValidate onSubmit={(e) => void submit(e)}>
        {customerError && <p className="zone-error" role="alert">{customerError}</p>}
        {submitError && <p className="zone-error" role="alert">{submitError}</p>}
        <div className="zone-form-grid">
          <label>Meter Number<input disabled={edit} value={values.id} onChange={(event) => setValues({ ...values, id: event.target.value })} placeholder="MTR-10099" />{errors.id && <small className="zone-field-error">{errors.id}</small>}</label>
          <label>Customer / owner<select value={values.ownerId} onChange={(event) => setValues({ ...values, ownerId: event.target.value })}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} ({customer.email})</option>)}</select>{errors.ownerId && <small className="zone-field-error">{errors.ownerId}</small>}</label>
          <label className="zone-form-wide">Installation address<input value={values.address} onChange={(event) => setValues({ ...values, address: event.target.value })} placeholder="Street address" />{errors.address && <small className="zone-field-error">{errors.address}</small>}</label>
          <label>Tariff category<select value={values.tariffCategory} onChange={(event) => setValues({ ...values, tariffCategory: event.target.value })}><option value="">Select category</option><option>Residential</option><option>Commercial</option><option>Industrial</option></select>{errors.tariffCategory && <small className="zone-field-error">{errors.tariffCategory}</small>}</label>
        </div>
        <div className="zone-form-actions">
          <button type="button" className="zone-button zone-button-outline" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="zone-button" disabled={saving}>{saving ? "Saving..." : edit ? "Save changes" : "Add meter"}</button>
        </div>
      </form>
    </Modal>
  );
}
