
import { useState } from "react";
import { Link } from "react-router-dom";
import { DataTable, ErrorState, LoadingState, PaginationControls } from "../../../shared/components/SharedComponents";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import {
  createZone,
  getZonesPage,
  updateZone,
  updateZoneStatus,
} from "../services/zoneService";
import type { EnterpriseListQuery } from "../services/listQuery";
import type {
  Zone,
  ZoneStatus,
  CreateZoneInput,
  ZoneFormInput,
} from "../types/zone";

const createEmptyForm = (): CreateZoneInput => ({
  name: "",
  admin: "",
  adminEmail: "",
  location: "",
  pincode: "",
  description: "",
});

function Zones() {
  const [query, setQuery] = useState<EnterpriseListQuery>({
    page: 1,
    perPage: 10,
    search: "",
    filters: { status: "All" },
    sort: "name",
    order: "asc",
  });
  const {
    items: zones,
    result,
    loading,
    error,
  } = useEnterprisePage(getZonesPage, query, "Unable to load zones. Check whether JSON Server is running.");

  const [showZoneForm, setShowZoneForm] = useState(false);
  const [editingZone, setEditingZone] = useState<Zone | null>(null);
  const [formData, setFormData] = useState<CreateZoneInput>(createEmptyForm);
  const [formError, setFormError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);

  const openAddForm = () => {
    setEditingZone(null);
    setFormData(createEmptyForm());
    setFormError("");
    setActionMessage("");
    setShowZoneForm(true);
  };

  const openEditForm = (zone: Zone) => {
    setEditingZone(zone);
    setFormData({
      name: zone.name,
      admin: zone.admin,
      adminEmail: "",
      location: zone.location,
      pincode: zone.pincode,
      description: zone.description,
    });
    setFormError("");
    setActionMessage("");
    setShowZoneForm(true);
  };

  const handleStatusAction = async (zone: Zone) => {
    const nextStatus: ZoneStatus =
      zone.status === "Active" ? "Inactive" : "Active";
    if (!window.confirm(`${nextStatus === "Inactive" ? "Deactivate" : "Activate"} ${zone.name}?`)) {
      return;
    }

    setStatusBusyId(zone.id);
    setFormError("");
    setActionMessage("");
    try {
      await updateZoneStatus(zone.id, nextStatus);
      setActionMessage(`${zone.name} is now ${nextStatus.toLowerCase()}.`);
      setQuery((current) => ({ ...current }));
    } catch (cause: unknown) {
      console.error("Unable to update zone status.", cause);
      setFormError("Unable to update zone status. Confirm JSON Server is running and try again.");
    } finally {
      setStatusBusyId(null);
    }
  };

  const handleFormChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleZoneSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");
    setActionMessage("");
    setSaving(true);
    try {
      if (editingZone) {
        const updateValues: ZoneFormInput = {
          name: formData.name,
          admin: formData.admin,
          location: formData.location,
          pincode: formData.pincode,
          description: formData.description,
        };
        await updateZone(editingZone.id, updateValues);
        setActionMessage(`${updateValues.name} was updated.`);
      } else {
        await createZone(formData);
        setActionMessage(`${formData.name} was created.`);
      }
      setShowZoneForm(false);
      setEditingZone(null);
      setFormData(createEmptyForm());
      setQuery((current) => ({ ...current }));
    } catch (cause: unknown) {
      console.error("Unable to save zone.", cause);
      setFormError(
        cause instanceof Error
          ? cause.message
          : "Unable to save the zone. Confirm JSON Server is running and try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  const setSort = (value: string) => {
    const [sort, order] = value.split("|");
    setQuery((current) => ({
      ...current,
      page: 1,
      sort,
      order: order === "desc" ? "desc" : "asc",
    }));
  };

  if (loading) return <LoadingState label="Loading zones..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="enterprise-dashboard">
      {/* Page Heading */}
      <div className="page-heading">
        <div>
          <h2>Zone Management</h2>
          <p>View and manage electricity distribution zones.</p>
        </div>

        <div className="zones-heading-actions">
          <span className="dashboard-date">
            Total Zones: {result?.items ?? 0}
          </span>

          <button
            type="button"
            className="add-zone-button"
            onClick={openAddForm}
            disabled={saving}
          >
            + Add Zone
          </button>
        </div>
      </div>

      {actionMessage && (
        <p className="success-message" role="status">{actionMessage}</p>
      )}
      {formError && !showZoneForm && (
        <p className="error-message" role="alert">{formError}</p>
      )}

      {showZoneForm && (
        <section className="add-zone-card">
          <div className="add-zone-heading">
            <div>
              <h3>{editingZone ? "Edit Zone" : "Add New Zone"}</h3>
              <p>{editingZone ? "Update zone and administrator details." : "Enter the distribution zone and administrator details."}</p>
            </div>

            <button
              type="button"
              className="close-form-button"
              onClick={() => setShowZoneForm(false)}
              aria-label="Close zone form"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleZoneSubmit}>
            <div className="zone-form-grid">
              <div className="form-field">
                <label htmlFor="name">Zone Name *</label>
                <input
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleFormChange}
                  placeholder="e.g. Kadapa North"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="admin">Zone Admin *</label>
                <input
                  id="admin"
                  name="admin"
                  value={formData.admin}
                  onChange={handleFormChange}
                  placeholder="Enter admin name"
                  required
                />
              </div>

              {!editingZone && (
                <div className="form-field">
                  <label htmlFor="adminEmail">Zone Admin Email *</label>
                  <input
                    id="adminEmail"
                    name="adminEmail"
                    type="email"
                    value={formData.adminEmail}
                    onChange={handleFormChange}
                    placeholder="admin@example.com"
                    required
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="location">Location *</label>
                <input
                  id="location"
                  name="location"
                  value={formData.location}
                  onChange={handleFormChange}
                  placeholder="Enter city or location"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="pincode">Pincode{editingZone ? "" : " *"}</label>
                <input
                  id="pincode"
                  name="pincode"
                  value={formData.pincode}
                  onChange={handleFormChange}
                  placeholder="6-digit pincode"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required={!editingZone}
                />
              </div>

              <div className="form-field full-width">
                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  name="description"
                  value={formData.description}
                  onChange={handleFormChange}
                  placeholder="Describe this distribution zone"
                  rows={3}
                />
              </div>
            </div>

            {formError && <p className="error-message" role="alert">{formError}</p>}

            <div className="zone-form-actions">
              <button
                type="button"
                className="cancel-button"
                onClick={() => {
                  setShowZoneForm(false);
                  setEditingZone(null);
                  setFormError("");
                }}
                disabled={saving}
              >
                Cancel
              </button>

              <button type="submit" className="submit-zone-button" disabled={saving}>
                {saving ? "Saving..." : editingZone ? "Save Changes" : "Create Zone"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search, status filter, and server-side sort */}
      <section className="zones-toolbar">
        <input
          type="search"
          placeholder="Search by zone, ID or admin..."
          value={query.search ?? ""}
          onChange={(event) => setQuery((current) => ({
            ...current,
            page: 1,
            search: event.target.value,
          }))}
          aria-label="Search zones"
        />

        <select
          value={query.filters?.status ?? "All"}
          onChange={(event) => setQuery((current) => ({
            ...current,
            page: 1,
            filters: { ...current.filters, status: event.target.value },
          }))}
          aria-label="Filter zones by status"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
        <select
          value={`${query.sort}|${query.order}`}
          onChange={(event) => setSort(event.target.value)}
          aria-label="Sort zones"
        >
          <option value="name|asc">Name A to Z</option>
          <option value="name|desc">Name Z to A</option>
          <option value="status|asc">Status A to Z</option>
          <option value="status|desc">Status Z to A</option>
          <option value="admin|asc">Admin A to Z</option>
          <option value="admin|desc">Admin Z to A</option>
        </select>
      </section>

      {/* Zones Table */}
      <section className="zones-table-card">
        <div className="zones-table-heading">
          <h3>All Zones</h3>
          <span>{result?.items ?? 0} results</span>
        </div>

        <DataTable
          data={zones}
          getRowKey={(zone) => zone.id}
          ariaLabel="Zones"
          scrollClassName="table-scroll"
          tableClassName="zones-table"
          hidePagination
          emptyTitle="No zones found"
          emptyDescription="No zones match your search."
          columns={[
            { id: "zone-id", header: "Zone ID", render: (zone) => zone.id },
            { id: "zone-name", header: "Zone Name", render: (zone) => <strong>{zone.name}</strong> },
            { id: "admin", header: "Zone Admin", render: (zone) => zone.admin },
            { id: "location", header: "Location", render: (zone) => zone.location },
            { id: "meters", header: "Meters", render: (zone) => zone.meterCount.toLocaleString() },
            {
              id: "status",
              header: "Status",
              render: (zone) => (
                <span className={`zone-status ${zone.status === "Active" ? "active" : "inactive"}`}>
                  {zone.status}
                </span>
              ),
            },
            {
              id: "actions",
              header: "Actions",
              render: (zone) => (
                <div className="zone-actions">
                  <Link to={`/enterprise/zones/${zone.id}`}>View</Link>
                  <button type="button" onClick={() => openEditForm(zone)}>Edit</button>
                  <button
                    type="button"
                    onClick={() => handleStatusAction(zone)}
                    disabled={statusBusyId !== null}
                  >
                    {statusBusyId === zone.id
                      ? "Saving..."
                      : zone.status === "Active"
                        ? "Deactivate"
                        : "Activate"}
                  </button>
                </div>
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
            itemLabel="zones"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
    </div>
  );
}

export default Zones;
