import API from "../../../services/http";
import type { ZoneAdmin } from "../types/zoneAdmin";
import type { EndUser } from "../types/endUser";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
  type JsonServerPage,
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

export async function getEnterpriseUserYears() {
  const [adminsResponse, consumersResponse] = await Promise.all([
    API.get<ZoneAdmin[]>("/zoneAdmins"),
    API.get<EndUser[]>("/endUsers"),
  ]);
  const years = [...adminsResponse.data, ...consumersResponse.data]
    .map((user) => Number(user.createdAt.slice(0, 4)))
    .filter(Number.isInteger);
  return [...new Set(years)].sort((left, right) => right - left);
}

async function getStatusCountForYear(
  resource: "/zoneAdmins" | "/endUsers",
  year: number,
  status: "Active" | "Inactive",
) {
  const response = await API.get<JsonServerPage<EnterpriseUser>>(resource, {
    params: {
      _page: 1,
      _per_page: 1,
      _where: JSON.stringify({
        createdAt: { contains: String(year) },
        status: { eq: status },
      }),
    },
  });
  return response.data.items;
}

export async function getEnterpriseUserStatusCountsForYear(year: number) {
  const [adminsActive, adminsInactive, consumersActive, consumersInactive] =
    await Promise.all([
      getStatusCountForYear("/zoneAdmins", year, "Active"),
      getStatusCountForYear("/zoneAdmins", year, "Inactive"),
      getStatusCountForYear("/endUsers", year, "Active"),
      getStatusCountForYear("/endUsers", year, "Inactive"),
    ]);

  return {
    active: adminsActive + consumersActive,
    inactive: adminsInactive + consumersInactive,
  };
}

export const getZoneAdmins = () =>
  API.get<ZoneAdmin[]>("/zoneAdmins");

export const getAllEndUsers = () =>
  API.get<EndUser[]>("/endUsers");