
import API from "../../../services/http";
import type { Zone } from "../types/zone";
import {
  getPagedResource,
  type EnterpriseListQuery,
  type JsonServerPage,
} from "./listQuery";

export const getZones = () => API.get<Zone[]>("/zones");

export const getZonesPage = (query: EnterpriseListQuery) =>
  getPagedResource<Zone>("/zones", query, ["id", "name", "admin", "location"]);

export const getZoneById = (zoneId: string) =>
  API.get<Zone>(`/zones/${zoneId}`);

export type { JsonServerPage };
