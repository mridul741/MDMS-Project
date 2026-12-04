
import { useState } from "react";
import { Link } from "react-router-dom";
import { ErrorState, LoadingState, PaginationControls } from "../../../shared/components/SharedComponents";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import { getZonesPage } from "../services/zoneService";
import type {
  Zone,
  ZoneStatus,
  CreateZoneInput,
} from "../types/zone";

const ZONE_FILTER_KEYS = ["status"] as const;

function Zones() {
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
  } = useEnterprisePage(getZonesPage, query, "Unable to load zones. Confirm the backend API is running.");

  // Add Zone form states
  const [showAddForm, setShowAddForm] = useState(false);
  const [formMessage, setFormMessage] = useState("");

  const [formData, setFormData] = useState<CreateZoneInput>({
    name: "",
    admin: "",
    location: "",
    pincode: "",
    description: "",
  });

  const handleStatusAction = (zone: Zone) => {
    const nextStatus: ZoneStatus =
      zone.status === "Active" ? "Inactive" : "Active";

    alert(
      `Phase 1 demo: ${zone.name} would be changed to ${nextStatus}. No data was saved.`
    );
  };

  // Handle Add Zone input changes
  const handleFormChange = (
    event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Validate Add Zone form (no database save in Phase 1)
  const handleAddZone = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    setFormMessage(
      "Zone details validated successfully. No data was saved in Phase 1."
    );

    setFormData({
      name: "",
      admin: "",
      location: "",
      pincode: "",
      description: "",
    });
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
            onClick={() => {
              setShowAddForm(!showAddForm);
              setFormMessage("");
            }}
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
              <h3>Add New Zone</h3>
              <p>Enter the distribution zone details.</p>
            </div>

            <button
              type="button"
              className="close-form-button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close Add Zone form"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleAddZone}>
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

            {formMessage && (
              <p className="success-message" role="status">
                {formMessage}
              </p>
            )}

            <div className="zone-form-actions">
              <button
                type="button"
                className="cancel-button"
                onClick={() => {
                  setShowAddForm(false);
                  setFormMessage("");
                }}
              >
                Cancel
              </button>

              <button type="submit" className="submit-zone-button">
                Validate Zone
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

                        <button
                          type="button"
                          onClick={() => handleStatusAction(zone)}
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
    </div>
  );
}

export default Zones;
