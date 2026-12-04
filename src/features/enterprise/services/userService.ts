import API from "../../../services/http";
import type { ZoneAdmin } from "../types/zoneAdmin";
import type { EndUser } from "../types/endUser";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
} from "./listQuery";

export type EnterpriseUser = ZoneAdmin | EndUser;

export const getEnterpriseUsersPage = (
  tab: "admins" | "consumers",
  query: EnterpriseListQuery,
) =>
  getPagedResource<EnterpriseUser>(
    tab === "admins" ? "/zoneAdmins" : "/endUsers",
    query,
    ["id", "name", "email", "zoneId"],
  );

export async function getEnterpriseUserCounts() {
  const [adminsActive, adminsInactive, consumersActive, consumersInactive] =
    await Promise.all([
      getResourceCount<ZoneAdmin>("/zoneAdmins", { status: "Active" }),
      getResourceCount<ZoneAdmin>("/zoneAdmins", { status: "Inactive" }),
      getResourceCount<EndUser>("/endUsers", { status: "Active" }),
      getResourceCount<EndUser>("/endUsers", { status: "Inactive" }),
    ]);

  return {
    admins: adminsActive + adminsInactive,
    consumers: consumersActive + consumersInactive,
    adminsActive,
    adminsInactive,
    consumersActive,
    consumersInactive,
    active: adminsActive + consumersActive,
    inactive: adminsInactive + consumersInactive,
  };
}

export const getZoneAdmins = () =>
  API.get<ZoneAdmin[]>("/zoneAdmins");

export const getAllEndUsers = () =>
  API.get<EndUser[]>("/endUsers");

export const updateEnterpriseUser = (
  userId: string,
  input: { name: string; phone: string; role: string; zoneId?: number | null },
) => API.put(`/users/${encodeURIComponent(userId)}`, input);

export const updateEnterpriseUserStatus = (
  userId: string,
  status: "Active" | "Deactivated",
) => API.patch(`/users/${encodeURIComponent(userId)}/status`, { status });