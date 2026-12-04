
import { useEffect, useState } from "react";
import axios from "axios";
import { Link } from "react-router-dom";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import { ErrorState, LoadingState, PaginationControls } from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getZoneAdmins } from "../services/userService";
import { createZone, getZonesPage, updateZone, updateZoneStatus } from "../services/zoneService";
import type { ZoneAdmin } from "../types/zoneAdmin";
import type { Zone } from "../types/zone";

const ZONE_FILTER_KEYS = ["status"] as const;

function Zones() {
  const toast = useToast();
  const { query, updateQuery: setQuery } = useUrlListQuery({
    defaultSort: "name",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: ZONE_FILTER_KEYS,
  });
  const {
    items: zones,
    result,
    loading,
    error,
    reload,
  } = useEnterprisePage(getZonesPage, query, "Unable to load zones. Confirm the backend API is running.");

  const [zoneAdmins, setZoneAdmins] = useState<ZoneAdmin[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingZone, setEditingZone] = useState<Zone | null>(null);
  const [savingZone, setSavingZone] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmZone, setConfirmZone] = useState<Zone | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const [formData, setFormData] = useState({
    name: "",
    assignedAdminId: "",
    location: "",
    pincode: "",
    latitude: "12.9141",
    longitude: "74.8560",
    description: "",
  });

  useEffect(() => {
    getZoneAdmins()
      .then((res) => setZoneAdmins(res.data))
      .catch(() => {});
  }, []);

  const openAddForm = () => {
    setEditingZone(null);
    setFormError("");
    setFormData({
      name: "",
      assignedAdminId: "",
      location: "",
      pincode: "",
      latitude: "12.9141",
      longitude: "74.8560",
      description: "",
    });
    setShowAddForm(true);
  };

  const openEditForm = (zone: Zone & { latitude?: number; longitude?: number }) => {
    setEditingZone(zone);
    setFormError("");
    setFormData({
      name: zone.name,
      assignedAdminId: "",
      location: zone.location,
      pincode: zone.pincode ?? "",
      latitude: String(zone.latitude ?? 12.9141),
      longitude: String(zone.longitude ?? 74.856),
      description: zone.description ?? "",
    });
    setShowAddForm(true);
  };

  const handleConfirmZoneStatus = async () => {
    if (!confirmZone || updatingStatus) return;
    const nextStatus = confirmZone.status === "Active" ? "Deactivated" : "Active";
    setUpdatingStatus(true);
    try {
      const res = await updateZoneStatus(confirmZone.id, nextStatus);
      toast.success(res.data.message || `Zone ${confirmZone.name} updated.`);
      setConfirmZone(null);
      reload();
    } catch (cause) {
      console.error(cause);
      toast.error("Failed to update zone status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleFormChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = event.target;
    setFormData((previous) => ({ ...previous, [name]: value }));
  };

  const handleSaveZone = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingZone) return;
    setFormError("");

    const lat = Number(formData.latitude);
    const lng = Number(formData.longitude);
    if (!formData.name.trim() || !formData.location.trim() || !formData.pincode.trim()) {
      setFormError("Zone name, location, and pincode are required.");
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setFormError("Enter valid latitude and longitude coordinates.");
      return;
    }

    setSavingZone(true);
    try {
      const payload = {
        name: formData.name.trim(),
        location: formData.location.trim(),
        pincode: formData.pincode.trim(),
        description: formData.description.trim(),
        latitude: lat,
        longitude: lng,
        assignedAdminId: formData.assignedAdminId ? Number(formData.assignedAdminId) : null,
      };
      if (editingZone) {
        await updateZone(editingZone.id, payload);
        toast.success(`Zone ${payload.name} updated.`);
      } else {
        await createZone(payload);
        toast.success(`Zone ${payload.name} created.`);
      }
      setShowAddForm(false);
      setEditingZone(null);
      reload();
    } catch (cause) {
      const msg = axios.isAxiosError(cause)
        ? ((cause.response?.data as { detail?: string; message?: string } | undefined)?.detail ??
          (cause.response?.data as { message?: string } | undefined)?.message ??
          "Failed to save zone.")
        : "Failed to save zone.";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSavingZone(false);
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
          >
            + Add Zone
          </button>
        </div>
      </div>

      {/* Add Zone Form */}
      {showAddForm && (
        <section className="add-zone-card">
          <div className="add-zone-heading">
            <div>
              <h3>{editingZone ? `Edit Zone: ${editingZone.name}` : "Add New Zone"}</h3>
              <p>Enter distribution zone details and coordinates.</p>
            </div>

            <button
              type="button"
              className="close-form-button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close Zone form"
            >
              ✕
            </button>
          </div>

          <form onSubmit={(e) => void handleSaveZone(e)}>
            <div className="zone-form-grid">
              <div className="form-field">
                <label htmlFor="name">Zone Name *</label>
                <input
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleFormChange}
                  placeholder="e.g. Mangalore South"
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="assignedAdminId">Zone Admin</label>
                <select
                  id="assignedAdminId"
                  name="assignedAdminId"
                  value={formData.assignedAdminId}
                  onChange={handleFormChange}
                >
                  <option value="">Unassigned / Keep existing</option>
                  {zoneAdmins.map((admin) => (
                    <option key={admin.id} value={admin.id}>
                      {admin.name} ({admin.email})
                    </option>
                  ))}
                </select>
              </div>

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
                <label htmlFor="pincode">Pincode *</label>
                <input
                  id="pincode"
                  name="pincode"
                  value={formData.pincode}
                  onChange={handleFormChange}
                  placeholder="6-digit pincode"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="latitude">Latitude *</label>
                <input
                  id="latitude"
                  name="latitude"
                  type="number"
                  step="any"
                  value={formData.latitude}
                  onChange={handleFormChange}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="longitude">Longitude *</label>
                <input
                  id="longitude"
                  name="longitude"
                  type="number"
                  step="any"
                  value={formData.longitude}
                  onChange={handleFormChange}
                  required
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

            {formError && (
              <p className="page-error" role="alert">
                {formError}
              </p>
            )}

            <div className="zone-form-actions">
              <button
                type="button"
                className="cancel-button"
                disabled={savingZone}
                onClick={() => {
                  setShowAddForm(false);
                  setFormError("");
                }}
              >
                Cancel
              </button>

              <button type="submit" className="submit-zone-button" disabled={savingZone}>
                {savingZone ? "Saving..." : editingZone ? "Save Zone" : "Create Zone"}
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

        <div className="table-scroll">
          <table className="zones-table">
            <thead>
              <tr>
                <th>Zone ID</th>
                <th>Zone Name</th>
                <th>Zone Admin</th>
                <th>Location</th>
                <th>Meters</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {zones.map((zone) => (
                <tr key={zone.id}>
                    <td>{zone.id}</td>
                    <td>
                      <strong>{zone.name}</strong>
                    </td>
                    <td>{zone.admin}</td>
                    <td>{zone.location}</td>
                    <td>{zone.meterCount.toLocaleString()}</td>

                    <td>
                      <span
                        className={`zone-status ${
                          zone.status === "Active"
                            ? "active"
                            : "inactive"
                        }`}
                      >
                        {zone.status}
                      </span>
                    </td>

                    <td>
                      <div className="zone-actions">
                        <Link to={`/enterprise/zones/${zone.id}`}>
                          View
                        </Link>
                        <button type="button" onClick={() => openEditForm(zone)}>
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmZone(zone)}
                        >
                          {zone.status === "Active"
                            ? "Deactivate"
                            : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
              ))}

              {zones.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-state">
                    No zones match your search.
                  </td>
                </tr>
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
            itemLabel="zones"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
      <ConfirmDialog
        open={confirmZone !== null}
        title={`${confirmZone?.status === "Active" ? "Deactivate" : "Activate"} zone?`}
        description={
          confirmZone?.status === "Active"
            ? `Deactivating ${confirmZone.name} affects ${confirmZone.meterCount} meter(s) in this zone.`
            : `Activate ${confirmZone?.name ?? ""}?`
        }
        confirmLabel={confirmZone?.status === "Active" ? "Deactivate" : "Activate"}
        loading={updatingStatus}
        tone={confirmZone?.status === "Active" ? "danger" : "primary"}
        onCancel={() => setConfirmZone(null)}
        onConfirm={() => void handleConfirmZoneStatus()}
      />
    </div>
  );
}

export default Zones;
