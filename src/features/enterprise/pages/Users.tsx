import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { ConfirmDialog } from "../../../shared/components/ConfirmDialog";
import {
  ErrorState,
  LoadingState,
  Modal,
  PaginationControls,
} from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { useUrlListQuery } from "../../../shared/hooks/useUrlListQuery";
import API from "../../../services/http";
import { aggregateUserStatusByYear } from "../../../shared/utils/readingCharts";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import {
  getEnterpriseUserCounts,
  getEnterpriseUsersPage,
  updateEnterpriseUser,
  updateEnterpriseUserStatus,
  type EnterpriseUser,
} from "../services/userService";
import type { EnterpriseListQuery } from "../services/listQuery";

type UserTab = "admins" | "consumers";

const USER_FILTER_KEYS = ["status"] as const;

function Users() {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<UserTab>("admins");
  const { query, updateQuery: setQuery } = useUrlListQuery({
    defaultSort: "name",
    defaultOrder: "asc",
    defaultPerPage: 10,
    filterKeys: USER_FILTER_KEYS,
  });
  const [counts, setCounts] = useState<{
    admins: number;
    consumers: number;
    adminsActive: number;
    adminsInactive: number;
    consumersActive: number;
    consumersInactive: number;
    active: number;
    inactive: number;
  } | null>(null);
  const [countsError, setCountsError] = useState("");
  const loader = useCallback(
    (pageQuery: EnterpriseListQuery) => getEnterpriseUsersPage(activeTab, pageQuery),
    [activeTab],
  );
  const { items: users, result, loading, error, reload } = useEnterprisePage<EnterpriseUser>(
    loader,
    query,
    "Unable to load users. Please try again.",
  );
  const [editingUser, setEditingUser] = useState<EnterpriseUser | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editZoneId, setEditZoneId] = useState("");
  const [savingUser, setSavingUser] = useState(false);
  const [confirmUser, setConfirmUser] = useState<EnterpriseUser | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [chartUsers, setChartUsers] = useState<
    Array<{ createdAt?: string; deactivatedAt?: string | null; status?: string }>
  >([]);

  useEffect(() => {
    let active = true;
    API.get<Array<{ createdAt?: string; deactivatedAt?: string | null; status?: string }>>(
      "/users",
    )
      .then((res) => {
        if (active && Array.isArray(res.data)) {
          setChartUsers(res.data);
        }
      })
      .catch(() => {
        // Fallback to currently loaded page users if /users list is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  const donutStats = useMemo(
    () =>
      aggregateUserStatusByYear(
        chartUsers.length > 0 ? chartUsers : users,
        selectedYear,
      ),
    [chartUsers, users, selectedYear],
  );

  const donutData = useMemo(
    () => [
      { name: "Active", value: donutStats.active, color: "#16a34a" },
      { name: "Deactivated", value: donutStats.deactivated, color: "#dc2626" },
    ],
    [donutStats],
  );
  // Zero-value slices draw a stray separator line, so only non-empty ones are charted.
  const donutSlices = donutData.filter((entry) => entry.value > 0);
  const donutTotal = donutStats.active + donutStats.deactivated;

  const openEditUser = (u: EnterpriseUser) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditPhone("+91-98000-00000");
    setEditZoneId(u.zoneId ?? "");
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser || savingUser) return;
    setSavingUser(true);
    try {
      await updateEnterpriseUser(editingUser.id, {
        name: editName.trim(),
        phone: editPhone.trim(),
        role: activeTab === "admins" ? "ZoneAdmin" : "Customer",
        zoneId: editZoneId ? Number(editZoneId) : null,
      });
      toast.success(`User ${editName.trim()} updated.`);
      setEditingUser(null);
      reload();
    } catch {
      toast.error("Failed to update user.");
    } finally {
      setSavingUser(false);
    }
  };

  const handleConfirmUserStatus = async () => {
    if (!confirmUser || updatingStatus) return;
    const nextStatus = confirmUser.status === "Active" ? "Deactivated" : "Active";
    setUpdatingStatus(true);
    try {
      await updateEnterpriseUserStatus(confirmUser.id, nextStatus);
      toast.success(`User ${confirmUser.name} ${nextStatus === "Active" ? "activated" : "deactivated"}.`);
      setConfirmUser(null);
      reload();
    } catch {
      toast.error("Failed to update user status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  useEffect(() => {
    let active = true;
    getEnterpriseUserCounts()
      .then((response) => {
        if (active) setCounts(response);
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setCountsError("Unable to load user summary counts.");
      });
    return () => {
      active = false;
    };
  }, []);

  const setSort = (value: string) => {
    const [sort, order] = value.split("|");
    setQuery((current) => ({
      ...current,
      page: 1,
      sort,
      order: order === "desc" ? "desc" : "asc",
    }));
  };

  if (loading) return <LoadingState label="Loading users..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="enterprise-dashboard">
      <div className="page-heading">
        <div>
          <h2>User Management</h2>
          <p>View and monitor zone administrators and consumers.</p>
        </div>
      </div>

      <section className="summary-grid">
        <div className="summary-card">
          <span>Total Users</span>
          <h3>{counts ? counts.admins + counts.consumers : "..."}</h3>
        </div>
        <div className="summary-card">
          <span>Active Users</span>
          <h3>{counts?.active ?? "..."}</h3>
        </div>
        <div className="summary-card">
          <span>Inactive Users</span>
          <h3>{counts?.inactive ?? "..."}</h3>
        </div>
      </section>
      {countsError && (
        <ErrorState title="User totals unavailable" description={countsError} />
      )}

      <section className="users-card" style={{ marginBottom: "1.25rem" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
            marginBottom: "0.75rem",
          }}
        >
          <div>
            <h3 style={{ margin: 0 }}>Active vs Deactivated Users ({selectedYear})</h3>
            <p className="muted" style={{ margin: "0.25rem 0 0" }}>
              Yearly breakdown computed from user creation and deactivation timestamps.
            </p>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span>Year</span>
            <select
              aria-label="Select year for user status chart"
              value={selectedYear}
              onChange={(event) => setSelectedYear(Number(event.target.value))}
            >
              {[currentYear - 2, currentYear - 1, currentYear].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="users-donut">
          <div className="users-donut-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutSlices}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={66}
                  outerRadius={94}
                  paddingAngle={donutSlices.length > 1 ? 2 : 0}
                  stroke="var(--mdms-card, #ffffff)"
                  strokeWidth={2}
                  isAnimationActive={false}
                >
                  {donutSlices.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [`${value} users`, name]} />
              </PieChart>
            </ResponsiveContainer>
            <div className="users-donut-center" aria-hidden="true">
              <strong>{donutTotal}</strong>
              <span>{donutTotal > 0 ? `${Math.round((donutStats.active / donutTotal) * 100)}% active` : "users"}</span>
            </div>
          </div>
          <ul className="users-donut-legend" aria-label={`Users in ${selectedYear}`}>
            {donutData.map((entry) => (
              <li key={entry.name}>
                <i style={{ background: entry.color }} aria-hidden="true" />
                <span>{entry.name}</span>
                <strong>{entry.value}</strong>
                <small>{donutTotal > 0 ? `${Math.round((entry.value / donutTotal) * 100)}%` : "—"}</small>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="users-card">
        <div className="zone-tabs">
          <button
            type="button"
            className={activeTab === "admins" ? "active" : ""}
            aria-pressed={activeTab === "admins"}
            onClick={() => {
              setActiveTab("admins");
              setQuery((current) => ({ ...current, page: 1, search: "", filters: { status: "All" } }));
            }}
          >
            Zone Admins ({counts?.admins ?? "..."})
          </button>
          <button
            type="button"
            className={activeTab === "consumers" ? "active" : ""}
            aria-pressed={activeTab === "consumers"}
            onClick={() => {
              setActiveTab("consumers");
              setQuery((current) => ({ ...current, page: 1, search: "", filters: { status: "All" } }));
            }}
          >
            Consumers ({counts?.consumers ?? "..."})
          </button>
        </div>

        <div className="users-summary">
          <span>
            Active: <strong>
              {counts
                ? (activeTab === "admins" ? counts.adminsActive : counts.consumersActive)
                : "..."}
            </strong>
          </span>
          <span>
            Inactive: <strong>
              {counts
                ? (activeTab === "admins" ? counts.adminsInactive : counts.consumersInactive)
                : "..."}
            </strong>
          </span>
        </div>

        <div className="zones-toolbar">
          <input
            type="search"
            aria-label="Search users"
            placeholder="Search by name, email, ID or zone..."
            value={query.search ?? ""}
            onChange={(event) => setQuery((current) => ({
              ...current,
              page: 1,
              search: event.target.value,
            }))}
          />
          <select
            aria-label="Filter users by status"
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
            aria-label="Sort users"
            value={`${query.sort}|${query.order}`}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="name|asc">Name A to Z</option>
            <option value="name|desc">Name Z to A</option>
            <option value="email|asc">Email A to Z</option>
            <option value="email|desc">Email Z to A</option>
            <option value="zoneId|asc">Zone ID A to Z</option>
            <option value="zoneId|desc">Zone ID Z to A</option>
          </select>
        </div>

        <div className="table-scroll">
          <table className="zones-table">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Zone ID</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>{user.id}</td>
                  <td><strong>{user.name}</strong></td>
                  <td>{user.email}</td>
                  <td>{user.zoneId}</td>
                  <td>
                    <span className={`zone-status ${user.status === "Active" ? "active" : "inactive"}`}>
                      {user.status}
                    </span>
                  </td>
                  <td>
                    <div className="zone-actions">
                      <button type="button" onClick={() => openEditUser(user)}>Edit</button>
                      <button type="button" onClick={() => setConfirmUser(user)}>
                        {user.status === "Active" ? "Deactivate" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr><td colSpan={6} className="empty-state">No users found.</td></tr>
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
            itemLabel="users"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>
      <Modal
        open={editingUser !== null}
        title={`Edit User ${editingUser?.name ?? ""}`}
        description="Update user details (Enterprise does not add customers)."
        onClose={() => setEditingUser(null)}
      >
        <form onSubmit={(e) => void handleSaveUser(e)} className="zone-form-grid">
          <div className="form-field">
            <label>Name</label>
            <input value={editName} onChange={(e) => setEditName(e.target.value)} required />
          </div>
          <div className="form-field">
            <label>Phone</label>
            <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} required />
          </div>
          <div className="form-field full-width">
            <label>Zone ID</label>
            <input value={editZoneId} onChange={(e) => setEditZoneId(e.target.value)} />
          </div>
          <div className="zone-form-actions full-width">
            <button type="button" className="cancel-button" onClick={() => setEditingUser(null)} disabled={savingUser}>Cancel</button>
            <button type="submit" className="submit-zone-button" disabled={savingUser}>{savingUser ? "Saving..." : "Save User"}</button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={confirmUser !== null}
        title={`${confirmUser?.status === "Active" ? "Deactivate" : "Activate"} user?`}
        description={`Confirm ${confirmUser?.status === "Active" ? "deactivating" : "activating"} ${confirmUser?.name ?? ""}?`}
        confirmLabel={confirmUser?.status === "Active" ? "Deactivate" : "Activate"}
        loading={updatingStatus}
        tone={confirmUser?.status === "Active" ? "danger" : "primary"}
        onCancel={() => setConfirmUser(null)}
        onConfirm={() => void handleConfirmUserStatus()}
      />
    </div>
  );
}

export default Users;
