import API from "../../../services/http";
import type { Meter } from "../types/meter";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
} from "./listQuery";

export const getMetersByZone = (zoneId: string) =>
  API.get<Meter[]>(`/meters?zoneId=${zoneId}`);

export const getAllMeters = () =>
  API.get<Meter[]>("/meters");

export const getMetersPage = (query: EnterpriseListQuery) =>
  getPagedResource<Meter>("/meters", query, ["id", "meterNumber", "endUserId"]);

export async function getMeterCounts() {
  const [active, inactive] = await Promise.all([
    getResourceCount<Meter>("/meters", { status: "Active" }),
    getResourceCount<Meter>("/meters", { status: "Inactive" }),
  ]);
  return { active, inactive, total: active + inactive };
}