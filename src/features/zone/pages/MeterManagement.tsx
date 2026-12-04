import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Eye, Gauge, MoreHorizontal, Pencil, Plus, Power } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { DataTable, Modal, PageHeader, SearchField, StatusBadge } from "../components/ZoneShared";
import {
  createMeter,
  getMeters,
  getUsers,
  updateMeter,
  updateMeterStatus,
} from "../services/zoneService";
import type { PaginatedResponse, ZoneMeter, ZoneUser } from "../types/zone";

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
  const { query, setPage, setSearch, setFilter } = useUrlListQuery({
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
  const queryKey = JSON.stringify([page, search, status, refreshTick]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [confirm, setConfirm] = useState<ZoneMeter | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    let active = true;
    getMeters({ page, perPage: 10, search, status })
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
  }, [page, queryKey, search, status]);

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

  return (
    <>
      <PageHeader
        title="Meter Management"
        subtitle="Monitor and manage the smart meters assigned to your assigned zone."
        actions={<button type="button" className="zone-button" onClick={() => setForm("add")}><Plus size={17} /> Add meter</button>}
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
          </div>
        </div>
        <DataTable
          rows={rows}
          rowKey={(meter) => meter.id}
          result={result}
          page={page}
          onPageChange={setPage}
          loading={loading}
          columns={[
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
