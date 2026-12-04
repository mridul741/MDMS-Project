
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

export const createZone = (input: {
  name: string;
  location: string;
  pincode: string;
  description: string;
  latitude?: number;
  longitude?: number;
  assignedAdminId?: number | null;
}) => API.post("/zones", input);

export const updateZone = (
  zoneId: string,
  input: {
    name: string;
    location: string;
    pincode: string;
    description: string;
    latitude?: number;
    longitude?: number;
    assignedAdminId?: number | null;
  },
) => API.put(`/zones/${encodeURIComponent(zoneId)}`, input);

export const updateZoneStatus = (
  zoneId: string,
  status: "Active" | "Deactivated",
) =>
  API.patch<{ id: number; status: string; affectedCount: number; message: string }>(
    `/zones/${encodeURIComponent(zoneId)}/status`,
    { status },
  );

export type { JsonServerPage };
