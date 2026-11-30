import { useEffect, useState, type FormEvent } from "react";
import { Eye, Gauge, MoreHorizontal, Pencil, Plus, Power } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { DataTable, Modal, PageHeader, SearchField, StatusBadge } from "../components/ZoneShared";
import { getMeters, getUsers, saveMeter, updateMeterStatus } from "../services/zoneService";
import type { PaginatedResponse, ZoneMeter, ZoneUser } from "../types/zone";

type FormMode = "add" | ZoneMeter | null;
type MeterFormValues = {
  meterNumber: string;
  ownerId: string;
  meterType: string;
};

const initialValues: MeterFormValues = {
  meterNumber: "",
  ownerId: "",
  meterType: "Smart Meter",
};

export default function MeterManagement() {
  const [searchParams] = useSearchParams();
  const [form, setForm] = useState<FormMode>(() => searchParams.get("add") === "true" ? "add" : null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ZoneMeter[]>([]);
  const [result, setResult] = useState<PaginatedResponse<ZoneMeter> | null>(null);
  const [customers, setCustomers] = useState<ZoneUser[]>([]);
  const [customerError, setCustomerError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const queryKey = JSON.stringify([page, search, status, refreshKey]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<ZoneMeter | null>(null);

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
        if (active) setLoadState({ key: queryKey, error: "Unable to load meters. Confirm JSON Server is running." });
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

  const updateFilter = (callback: () => void) => {
    callback();
    setPage(1);
  };
  const closeForm = () => {
    setForm(null);
    setActionError("");
  };

  const submitMeter = async (values: MeterFormValues) => {
    if (!form) return;
    setSaving(true);
    setActionError("");
    try {
      await saveMeter(values, form === "add" ? undefined : form.id);
      setForm(null);
      setMessage(form === "add" ? "Meter added successfully." : "Meter details saved.");
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      console.error("Unable to save meter.", cause);
      setActionError(cause instanceof Error ? cause.message : "Unable to save meter changes.");
    } finally {
      setSaving(false);
    }
  };

  const changeMeterStatus = async () => {
    if (!confirm) return;
    setSaving(true);
    setActionError("");
    try {
      await updateMeterStatus(confirm.id, confirm.status !== "Active");
      setMessage(`${confirm.meterNumber} status updated.`);
      setConfirm(null);
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      console.error("Unable to update meter status.", cause);
      setActionError(cause instanceof Error ? cause.message : "Unable to update meter status.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Meter Management"
        subtitle="Monitor and manage the smart meters assigned to Mangalore Zone."
        actions={<button type="button" className="zone-button" onClick={() => { setMessage(""); setActionError(""); setForm("add"); }}><Plus size={17} /> Add meter</button>}
      />
      {error && <p className="zone-error" role="alert">{error}</p>}
      {actionError && !form && <p className="zone-error" role="alert">{actionError}</p>}
      {message && <p className="zone-inline-message" role="status">{message}</p>}
      <section className="zone-panel">
        <div className="zone-table-toolbar">
          <div><h2>Smart meters <span className="zone-count-badge">{result?.items ?? "—"} total</span></h2><p><Gauge size={13} /> Mangalore Zone</p></div>
          <div className="zone-table-filters">
            <SearchField value={search} onChange={(value) => updateFilter(() => setSearch(value))} placeholder="Search meter ID or owner..." />
            <select className="zone-select" aria-label="Filter meter status" value={status} onChange={(event) => updateFilter(() => setStatus(event.target.value))}>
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
            { label: "METER ID", render: (meter) => <Link className="zone-meter-link" to={`/zone/meters/${meter.id}`}><Gauge size={16} /> {meter.meterNumber}<small>{meter.id}</small></Link> },
            { label: "OWNER", render: (meter) => <div className="zone-person-cell"><span className="zone-small-avatar">{meter.ownerName.split(" ").map((part) => part[0]).join("")}</span><span><strong>{meter.ownerName}</strong><small>{meter.ownerId}</small></span></div> },
            { label: "STATUS", render: (meter) => <StatusBadge value={meter.status} /> },
            { label: "LATEST CONSUMPTION", render: (meter) => meter.latestConsumption === null
              ? <span className="zone-muted">No readings</span>
              : <div><strong>{meter.latestConsumption.toFixed(2)} <span className="zone-muted">kWh</span></strong><small className="zone-cell-subtitle">{meter.latestReadingDate}</small></div> },
            { label: "ACTIONS", render: (meter) => (
              <details className="zone-row-menu">
                <summary aria-label={`Actions for ${meter.meterNumber}`}><MoreHorizontal size={19} /></summary>
                <div>
                  <Link to={`/zone/meters/${meter.id}`}><Eye size={15} /> View details</Link>
                  <button type="button" onClick={() => { setMessage(""); setActionError(""); setForm(meter); }}><Pencil size={15} /> Edit meter type</button>
                  <button type="button" onClick={() => { setActionError(""); setConfirm(meter); }}><Power size={15} /> {meter.status === "Active" ? "Deactivate" : "Activate"}</button>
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
        actionError={actionError}
        saving={saving}
        onClose={closeForm}
        onSubmit={submitMeter}
      />
      <Modal
        title={`${confirm?.status === "Active" ? "Deactivate" : "Activate"} meter?`}
        description="The status change will be saved to the Zone meter record."
        open={confirm !== null}
        onClose={() => { if (!saving) setConfirm(null); }}
      >
        {actionError && <p className="zone-error" role="alert">{actionError}</p>}
        <p>Confirm the status action for <strong>{confirm?.meterNumber}</strong>?</p>
        <div className="zone-form-actions">
          <button type="button" className="zone-button zone-button-outline" disabled={saving} onClick={() => setConfirm(null)}>Cancel</button>
          <button type="button" className="zone-button" disabled={saving} onClick={changeMeterStatus}>{saving ? "Saving…" : "Confirm action"}</button>
        </div>
      </Modal>
    </>
  );
}

function MeterForm({
  mode,
  customers,
  customerError,
  actionError,
  saving,
  onClose,
  onSubmit,
}: {
  mode: FormMode;
  customers: ZoneUser[];
  customerError: string;
  actionError: string;
  saving: boolean;
  onClose: () => void;
  onSubmit: (values: MeterFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState<MeterFormValues>(() => mode && mode !== "add"
    ? { meterNumber: mode.meterNumber, ownerId: mode.ownerId, meterType: mode.meterType }
    : initialValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const edit = mode !== null && mode !== "add";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!values.meterNumber.trim()) next.meterNumber = "Meter number is required.";
    if (!edit && !/^MNG\d{4}$/.test(values.meterNumber)) {
      next.meterNumber = "Use MNG followed by four digits.";
    }
    if (!values.ownerId) next.ownerId = "Select a customer.";
    if (!values.meterType.trim()) next.meterType = "Select a meter type.";
    setErrors(next);
    if (Object.keys(next).length === 0) await onSubmit(values);
  };

  return (
    <Modal
      title={edit ? "Edit meter" : "Add meter"}
      description={edit
        ? "Update the meter type. Meter number and customer ownership are retained to preserve reading and billing history."
        : "Register a meter using the fields stored in the Zone data."}
      open={mode !== null}
      onClose={() => { if (!saving) onClose(); }}
    >
      <form className="zone-form" noValidate onSubmit={submit}>
        {customerError && <p className="zone-error" role="alert">{customerError}</p>}
        {actionError && <p className="zone-error" role="alert">{actionError}</p>}
        <div className="zone-form-grid">
          <label>Meter number<input disabled={edit || saving} value={values.meterNumber} onChange={(event) => setValues({ ...values, meterNumber: event.target.value.trim().toUpperCase() })} placeholder="MNG1050" />{errors.meterNumber && <small className="zone-field-error">{errors.meterNumber}</small>}</label>
          <label>Customer / owner<select disabled={edit || saving} value={values.ownerId} onChange={(event) => setValues({ ...values, ownerId: event.target.value })}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.id}</option>)}</select>{errors.ownerId && <small className="zone-field-error">{errors.ownerId}</small>}</label>
          <label>Meter type<select disabled={saving} value={values.meterType} onChange={(event) => setValues({ ...values, meterType: event.target.value })}><option value="">Select meter type</option><option>Smart Meter</option><option>Prepaid Meter</option><option>Conventional Meter</option></select>{errors.meterType && <small className="zone-field-error">{errors.meterType}</small>}</label>
        </div>
        <div className="zone-form-actions">
          <button type="button" className="zone-button zone-button-outline" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="zone-button" disabled={saving || Boolean(customerError)}>{saving ? "Saving…" : edit ? "Save meter" : "Add meter"}</button>
        </div>
      </form>
    </Modal>
  );
}
