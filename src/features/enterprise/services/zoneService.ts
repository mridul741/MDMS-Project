
import API from "../../../services/http";
import type { ZoneAdminRecord } from "../../../shared/contracts/data";
import type { ZoneSettings } from "../../zone/types/zone";
import type { Zone } from "../types/zone";
import type { CreateZoneInput, ZoneFormInput, ZoneStatus } from "../types/zone";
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

function normalizeZoneInput(input: ZoneFormInput): ZoneFormInput {
  return {
    name: input.name.trim(),
    admin: input.admin.trim(),
    location: input.location.trim(),
    pincode: input.pincode.trim(),
    description: input.description.trim(),
  };
}

function validateZoneInput(input: ZoneFormInput, allowEmptyPincode = false) {
  if (!input.name || !input.admin || !input.location) {
    throw new Error("Zone name, administrator, and location are required.");
  }
  if ((!allowEmptyPincode || input.pincode) && !/^\d{6}$/.test(input.pincode)) {
    throw new Error("Enter a valid 6-digit pincode.");
  }
}

export async function createZone(input: CreateZoneInput): Promise<Zone> {
  const values = normalizeZoneInput(input);
  const adminEmail = input.adminEmail.trim().toLowerCase();
  validateZoneInput(values);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    throw new Error("Enter a valid zone administrator email address.");
  }

  const [zonesResponse, adminsResponse] = await Promise.all([
    getZones(),
    API.get<ZoneAdminRecord[]>("/zoneAdmins"),
  ]);
  if (zonesResponse.data.some((zone) => zone.name.toLowerCase() === values.name.toLowerCase())) {
    throw new Error("A zone with this name already exists.");
  }
  if (adminsResponse.data.some((admin) => admin.email.toLowerCase() === adminEmail)) {
    throw new Error("A zone administrator already uses this email address.");
  }

  const zoneData: Omit<Zone, "id"> = {
    ...values,
    meterCount: 0,
    status: "Active",
  };

  const rollback: Array<() => Promise<unknown>> = [];
  let createdZone: Zone;
  try {
    const zoneResponse = await API.post<Zone>("/zones", zoneData);
    createdZone = zoneResponse.data;
    rollback.push(() => API.delete(`/zones/${createdZone.id}`));
    const adminResponse = await API.post<ZoneAdminRecord>("/zoneAdmins", {
      name: values.admin,
      email: adminEmail,
      zoneId: createdZone.id,
      status: "Active",
      createdAt: new Date().toISOString(),
    });
    rollback.push(() => API.delete(`/zoneAdmins/${adminResponse.data.id}`));
    const settings: ZoneSettings = {
      id: createdZone.id,
      zoneId: createdZone.id,
      highConsumption: 300,
      lowConsumption: 10,
      readingFrequencyMinutes: 60,
      inactiveMeterHours: 24,
      notifications: { email: true, sms: false, inApp: true },
    };
    await API.post<ZoneSettings>("/zoneSettings", settings);
  } catch (cause) {
    let rollbackFailed = false;
    for (const removeRecord of rollback.reverse()) {
      try {
        await removeRecord();
      } catch (rollbackCause) {
        rollbackFailed = true;
        console.error("Unable to roll back a partially created zone.", rollbackCause);
      }
    }
    if (rollbackFailed) {
      throw new Error(
        "Zone creation failed and related records could not all be removed.",
        { cause },
      );
    }
    throw cause;
  }

  return createdZone;
}

export async function updateZone(zoneId: string, input: ZoneFormInput): Promise<Zone> {
  const values = normalizeZoneInput(input);
  validateZoneInput(values, true);

  const [zonesResponse, adminsResponse] = await Promise.all([
    getZones(),
    API.get<ZoneAdminRecord[]>("/zoneAdmins", { params: { zoneId } }),
  ]);
  const currentZone = zonesResponse.data.find((zone) => zone.id === zoneId);
  if (!currentZone) throw new Error("The selected zone no longer exists.");
  if (zonesResponse.data.some((zone) =>
    zone.id !== zoneId && zone.name.toLowerCase() === values.name.toLowerCase()
  )) {
    throw new Error("A zone with this name already exists.");
  }
  const admin = adminsResponse.data[0];
  if (!admin) throw new Error("The selected zone has no linked administrator.");

  const updatedZone: Zone = { ...currentZone, ...values };
  await API.patch<ZoneAdminRecord>(`/zoneAdmins/${admin.id}`, { name: values.admin });
  try {
    const response = await API.patch<Zone>(`/zones/${zoneId}`, updatedZone);
    return response.data;
  } catch (cause) {
    try {
      await API.patch<ZoneAdminRecord>(`/zoneAdmins/${admin.id}`, { name: admin.name });
    } catch (rollbackCause) {
      console.error("Unable to restore the zone administrator after a failed zone update.", {
        cause,
        rollbackCause,
      });
      throw new Error(
        "Zone update failed and the administrator name could not be restored.",
        { cause: rollbackCause },
      );
    }
    throw cause;
  }
}

export async function updateZoneStatus(zoneId: string, status: ZoneStatus) {
  const response = await API.patch<Zone>(`/zones/${zoneId}`, { status });
  return response.data;
}

export type { JsonServerPage };
