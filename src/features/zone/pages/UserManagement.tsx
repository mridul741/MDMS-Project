import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import { Eye, MoreHorizontal, Pencil, Plus, Power, Upload, UserRound } from "lucide-react";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { CsvImportModal } from "../components/CsvImportModal";
import { DataTable, Modal, PageHeader, SearchField, StatusBadge } from "../components/ZoneShared";
import {
  createCustomer,
  getUser,
  getUserMeters,
  getUsers,
  updateCustomer,
  updateCustomerStatus,
} from "../services/zoneService";
import type { PaginatedResponse, ZoneMeter, ZoneUser } from "../types/zone";

const USER_FILTER_KEYS = ["status"] as const;
type CustomerFormMode = "add" | ZoneUser | null;

export default function UserManagement() {
  const toast = useToast();
  const { query, setPage, setSearch, setFilter, setSort, setPerPage } = useUrlListQuery({
    defaultSort: "id",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: USER_FILTER_KEYS,
  });
  const search = query.search ?? "";
  const status = query.filters?.status ?? "All";
  const page = query.page;
  const [refreshTick, setRefreshTick] = useState(0);
  const [rows, setRows] = useState<ZoneUser[]>([]);
  const [result, setResult] = useState<PaginatedResponse<ZoneUser> | null>(null);
  const queryKey = JSON.stringify([page, query.perPage, search, status, query.sort, query.order, refreshTick]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== queryKey;
  const error = loadState?.key === queryKey ? loadState.error ?? "" : "";
  const [selected, setSelected] = useState<ZoneUser | null>(null);
  const [ownedMeters, setOwnedMeters] = useState<ZoneMeter[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [form, setForm] = useState<CustomerFormMode>(null);
  const [confirm, setConfirm] = useState<ZoneUser | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    let active = true;
    getUsers({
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
        if (active) setLoadState({ key: queryKey, error: "Unable to load customers. Confirm the backend API is running." });
      });
    return () => { active = false; };
  }, [page, query.perPage, query.sort, query.order, queryKey, search, status]);

  const viewCustomer = (customer: ZoneUser) => {
    setSelected(customer);
    setDetailLoading(true);
    setDetailError("");
    Promise.all([getUser(customer.id), getUserMeters(customer.id)])
      .then(([userResponse, meterResponse]) => {
        setSelected(userResponse.data);
        setOwnedMeters(meterResponse.data);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        setDetailError("Unable to load customer details.");
      })
      .finally(() => setDetailLoading(false));
  };

  const handleConfirmStatus = async () => {
    if (!confirm || updatingStatus) return;
    const nextStatus = confirm.status === "Active" ? "Deactivated" : "Active";
    setUpdatingStatus(true);
    try {
      await updateCustomerStatus(confirm.id, nextStatus);
      toast.success(`Customer ${confirm.name} ${nextStatus === "Active" ? "activated" : "deactivated"}.`);
      setConfirm(null);
      setRefreshTick((t) => t + 1);
    } catch (cause) {
      console.error("Unable to update customer status.", cause);
      toast.error("Failed to update customer status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <>
      <PageHeader
        title="User Management"
        subtitle="View and manage customers registered under your assigned zone."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="zone-button zone-button-outline" onClick={() => setImportOpen(true)}>
              <Upload size={16} /> Import CSV
            </button>
            <button type="button" className="zone-button" onClick={() => setForm("add")}>
              <Plus size={17} /> Add customer
            </button>
          </div>
        }
      />
      {error && <p className="zone-error" role="alert">{error}</p>}
      <section className="zone-panel">
        <div className="zone-table-toolbar">
          <div><h2>Customers <span className="zone-count-badge">{result?.items ?? "—"} total</span></h2><p><UserRound size={13} /> your assigned zone</p></div>
          <div className="zone-table-filters">
            <SearchField value={search} onChange={setSearch} placeholder="Search name, ID, email..." />
            <select className="zone-select" aria-label="Filter customer status" value={status} onChange={(event) => setFilter("status", event.target.value)}>
              <option value="All">All statuses</option><option>Active</option><option>Deactivated</option>
            </select>
            <select
              className="zone-select"
              aria-label="Sort customers"
              value={`${query.sort}|${query.order}`}
              onChange={(event) => {
                const [sort, order] = event.target.value.split("|");
                setSort(sort, order === "desc" ? "desc" : "asc");
              }}
            >
              <option value="id|asc">Customer ID (A–Z)</option>
              <option value="id|desc">Customer ID (Z–A)</option>
              <option value="name|asc">Name (A–Z)</option>
              <option value="name|desc">Name (Z–A)</option>
              <option value="email|asc">Email (A–Z)</option>
              <option value="email|desc">Email (Z–A)</option>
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
          rowKey={(customer) => customer.id}
          result={result}
          page={page}
          pageSize={query.perPage}
          onPageChange={setPage}
          loading={loading}
          columns={[
            { label: "CUSTOMER ID", render: (customer) => <span className="zone-id">{customer.id}</span> },
            { label: "CUSTOMER NAME", render: (customer) => <div className="zone-person-cell"><span className="zone-small-avatar">{customer.name.split(" ").map((part) => part[0]).join("")}</span><strong>{customer.name}</strong></div> },
            { label: "EMAIL", render: (customer) => <span className="zone-muted">{customer.email}</span> },
            { label: "PHONE", render: (customer) => customer.phone || "—" },
            { label: "METERS", render: (customer) => <span className="zone-count-badge">{customer.meterCount}</span> },
            { label: "STATUS", render: (customer) => <StatusBadge value={customer.status} /> },
            { label: "ACTIONS", render: (customer) => (
              <details className="zone-row-menu">
                <summary aria-label={`Actions for ${customer.name}`}><MoreHorizontal size={19} /></summary>
                <div>
                  <button type="button" onClick={() => viewCustomer(customer)}><Eye size={15} /> View details</button>
                  <button type="button" onClick={() => setForm(customer)}><Pencil size={15} /> Edit customer</button>
                  <button type="button" onClick={() => setConfirm(customer)}><Power size={15} /> {customer.status === "Active" ? "Deactivate" : "Activate"}</button>
                </div>
              </details>
            ) },
          ]}
        />
      </section>
      <Modal title="Customer details" description="Customer profile and meters assigned in this zone." open={selected !== null} onClose={() => { setSelected(null); setOwnedMeters([]); }}>
        {detailLoading && <div className="zone-table-message">Loading customer details…</div>}
        {detailError && <p className="zone-error" role="alert">{detailError}</p>}
        {selected && !detailLoading && (
          <>
            <dl className="zone-detail-grid zone-customer-details">
              <div><dt>Customer ID</dt><dd>{selected.id}</dd></div><div><dt>Full name</dt><dd>{selected.name}</dd></div>
              <div><dt>Email</dt><dd>{selected.email}</dd></div><div><dt>Phone</dt><dd>{selected.phone || "—"}</dd></div>
              <div className="zone-form-wide"><dt>Assigned zone</dt><dd>{selected.zoneName || selected.zoneId}</dd></div><div><dt>Account status</dt><dd><StatusBadge value={selected.status} /></dd></div>
            </dl>
            <div className="zone-modal-subheading"><h3>Owned meters</h3><span>{ownedMeters.length}</span></div>
            <div className="zone-owned-meters">
              {ownedMeters.length ? ownedMeters.map((meter) => <div key={meter.id}><strong>{meter.id}</strong><span>{meter.tariffCategory} · {meter.lastReading.toLocaleString()} kWh</span><StatusBadge value={meter.status} /></div>) : <p className="zone-muted">No meters assigned.</p>}
            </div>
          </>
        )}
      </Modal>
      <CustomerForm
        key={form === null ? "closed" : form === "add" ? "add" : form.id}
        mode={form}
        onClose={() => setForm(null)}
        onSaved={(msg) => {
          setForm(null);
          toast.success(msg);
          setRefreshTick((t) => t + 1);
        }}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={`${confirm?.status === "Active" ? "Deactivate" : "Activate"} customer?`}
        description={`Confirm ${confirm?.status === "Active" ? "deactivating" : "activating"} ${confirm?.name ?? ""}?`}
        confirmLabel={confirm?.status === "Active" ? "Deactivate" : "Activate"}
        loading={updatingStatus}
        tone={confirm?.status === "Active" ? "danger" : "primary"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => void handleConfirmStatus()}
      />
      <CsvImportModal
        kind="customers"
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => setRefreshTick((t) => t + 1)}
      />
    </>
  );
}

function CustomerForm({
  mode,
  onClose,
  onSaved,
}: {
  mode: CustomerFormMode;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const toast = useToast();
  const edit = mode !== null && mode !== "add";
  const [name, setName] = useState(edit && mode ? mode.name : "");
  const [email, setEmail] = useState(edit && mode ? mode.email : "");
  const [phone, setPhone] = useState(edit && mode ? mode.phone : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSubmitError("");
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Customer name is required.";
    if (!edit && !email.trim()) next.email = "Email address is required.";
    else if (!edit && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter a valid email address.";
    if (!phone.trim()) next.phone = "Phone number is required.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      if (edit && mode) {
        await updateCustomer(mode.id, { name: name.trim(), phone: phone.trim() });
        onSaved(`Customer ${name.trim()} updated.`);
      } else {
        await createCustomer({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
        });
        onSaved(`Customer ${name.trim()} created and credentials dispatched.`);
      }
    } catch (cause) {
      const msg = axios.isAxiosError(cause)
        ? ((cause.response?.data as { detail?: string; message?: string } | undefined)?.detail ??
          (cause.response?.data as { message?: string } | undefined)?.message ??
          "Failed to save customer.")
        : "Failed to save customer.";
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={edit ? "Edit customer" : "Add customer"} description="Save customer details in your assigned zone." open={mode !== null} onClose={onClose}>
      <form className="zone-form" noValidate onSubmit={(e) => void submit(e)}>
        {submitError && <p className="zone-error" role="alert">{submitError}</p>}
        <div className="zone-form-grid">
          <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aarav Nair" />{errors.name && <small className="zone-field-error">{errors.name}</small>}</label>
          <label>Email address<input type="email" disabled={edit} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="customer@mdms.local" />{errors.email && <small className="zone-field-error">{errors.email}</small>}</label>
          <label className="zone-form-wide">Phone number<input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91-98200-00001" />{errors.phone && <small className="zone-field-error">{errors.phone}</small>}</label>
        </div>
        <div className="zone-form-actions">
          <button type="button" className="zone-button zone-button-outline" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="zone-button" disabled={saving}>{saving ? "Saving..." : edit ? "Save changes" : "Create customer"}</button>
        </div>
      </form>
    </Modal>
  );
}
