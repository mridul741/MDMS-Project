import { useCallback, useEffect, useState } from "react";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import {
  DataTable,
  ErrorState,
  LoadingState,
  PaginationControls,
  SectionCard,
  Modal,
} from "../../../shared/components/SharedComponents";
import { useEnterprisePage } from "../hooks/useEnterprisePage";
import {
  getEnterpriseUserCounts,
  getEnterpriseUsersPage,
  getEnterpriseUserStatusCountsForYear,
  getEnterpriseUserYears,
  type EnterpriseUser,
} from "../services/userService";
import type { EnterpriseListQuery } from "../services/listQuery";
import { getZones } from "../services/zoneService";
import type { Zone } from "../types/zone";

type UserTab = "admins" | "consumers";
type StatusCounts = { active: number; inactive: number };
const USER_STATUS_COLORS = ["#16835d", "#c23e49"];

function Users() {
  const [activeTab, setActiveTab] = useState<UserTab>("admins");
  const [query, setQuery] = useState<EnterpriseListQuery>({
    page: 1,
    perPage: 10,
    search: "",
    filters: { status: "All" },
    sort: "name",
    order: "asc",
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
  const [yearOptions, setYearOptions] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [yearCounts, setYearCounts] = useState<StatusCounts | null>(null);
  const [yearCountsError, setYearCountsError] = useState("");
  const [zones, setZones] = useState<Zone[]>([]);
  const [selectedUser, setSelectedUser] = useState<EnterpriseUser | null>(null);
  const loader = useCallback(
    (pageQuery: EnterpriseListQuery) => getEnterpriseUsersPage(activeTab, pageQuery),
    [activeTab],
  );
  const { items: users, result, loading, error } = useEnterprisePage<EnterpriseUser>(
    loader,
    query,
    "Unable to load users. Please try again.",
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      getEnterpriseUserCounts(),
      getEnterpriseUserYears(),
      getZones(),
    ])
      .then(([response, years, zoneResponse]) => {
        if (!active) return;
        setCounts(response);
        setYearOptions(years);
        setZones(zoneResponse.data);
        if (years.length > 0) {
          setSelectedYear((current) => years.includes(current) ? current : years[0]);
        }
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setCountsError("Unable to load user summary or year options.");
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getEnterpriseUserStatusCountsForYear(selectedYear)
      .then((response) => {
        if (active) {
          setYearCounts(response);
          setYearCountsError("");
        }
      })
      .catch((cause: unknown) => {
        console.error(cause);
        if (active) setYearCountsError("Unable to load active and inactive users for this year.");
      });
    return () => {
      active = false;
    };
  }, [selectedYear]);

  const getZoneName = (zoneId: string) =>
    zones.find((zone) => zone.id === zoneId)?.name ?? zoneId;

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

      <SectionCard
        title={`User Status in ${selectedYear}`}
        description="Active and inactive administrators and consumers by creation year."
        actions={
          <label className="enterprise-chart-filter">
            <span>Year</span>
            <select
              aria-label="Select user status chart year"
              value={selectedYear}
              onChange={(event) => setSelectedYear(Number(event.target.value))}
            >
              {(yearOptions.length ? yearOptions : [selectedYear]).map((year) => (
                <option key={year} value={year}>{year}</option>
              ))}
            </select>
          </label>
        }
      >
        {yearCountsError ? (
          <ErrorState title="User status chart unavailable" description={yearCountsError} />
        ) : !yearCounts ? (
          <p className="enterprise-chart-empty">Loading user status...</p>
        ) : yearCounts.active + yearCounts.inactive === 0 ? (
          <p className="enterprise-chart-empty">No users were created in {selectedYear}.</p>
        ) : (
          <div className="enterprise-chart enterprise-user-chart">
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={[
                    { name: "Active", value: yearCounts.active },
                    { name: "Inactive", value: yearCounts.inactive },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={96}
                  paddingAngle={3}
                >
                  {USER_STATUS_COLORS.map((color) => (
                    <Cell key={color} fill={color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => [`${Number(value)} users`, ""]} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        )}
      </SectionCard>

      <section className="users-card">
        <div className="zone-tabs">
          <button
            type="button"
            className={activeTab === "admins" ? "active" : ""}
            aria-pressed={activeTab === "admins"}
            onClick={() => {
              setActiveTab("admins");
              setSelectedUser(null);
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
              setSelectedUser(null);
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

        <DataTable
          data={users}
          getRowKey={(user) => user.id}
          ariaLabel="Enterprise users"
          scrollClassName="table-scroll"
          tableClassName="zones-table"
          hidePagination
          emptyTitle="No users found"
          emptyDescription="No users match the selected filters."
          columns={[
            { id: "user-id", header: "User ID", render: (user) => user.id },
            { id: "name", header: "Name", render: (user) => <strong>{user.name}</strong> },
            { id: "email", header: "Email", render: (user) => user.email },
            { id: "role", header: "Role", render: () => activeTab === "admins" ? "Zone Admin" : "End-user" },
            {
              id: "zone",
              header: "Zone",
              render: (user) => `${getZoneName(user.zoneId)} (${user.zoneId})`,
            },
            {
              id: "status",
              header: "Status",
              render: (user) => (
                <span className={`zone-status ${user.status === "Active" ? "active" : "inactive"}`}>
                  {user.status}
                </span>
              ),
            },
            {
              id: "actions",
              header: "Actions",
              render: (user) => (
                <button
                  type="button"
                  className="enterprise-user-view"
                  onClick={() => setSelectedUser(user)}
                >
                  View
                </button>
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
            itemLabel="users"
            onPageChange={(page) => setQuery((current) => ({ ...current, page }))}
            onPerPageChange={(perPage) => setQuery((current) => ({ ...current, page: 1, perPage }))}
          />
        )}
      </section>

      <Modal
        title="User Details"
        description="Read-only account information."
        open={selectedUser !== null}
        onClose={() => setSelectedUser(null)}
      >
        {selectedUser && (
          <dl className="enterprise-user-details">
            <div><dt>User ID</dt><dd>{selectedUser.id}</dd></div>
            <div><dt>Name</dt><dd>{selectedUser.name}</dd></div>
            <div><dt>Email</dt><dd>{selectedUser.email}</dd></div>
            <div><dt>Role</dt><dd>{activeTab === "admins" ? "Zone Admin" : "End-user"}</dd></div>
            <div><dt>Zone</dt><dd>{getZoneName(selectedUser.zoneId)} ({selectedUser.zoneId})</dd></div>
            <div><dt>Status</dt><dd>{selectedUser.status}</dd></div>
            <div><dt>Created</dt><dd>{new Date(selectedUser.createdAt).toLocaleDateString("en-IN")}</dd></div>
          </dl>
        )}
      </Modal>
    </div>
  );
}

export default Users;
