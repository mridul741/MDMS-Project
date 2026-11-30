
import type { ZoneRecord } from "../../../shared/contracts/data";

export type ZoneStatus = ZoneRecord["status"];
export type Zone = ZoneRecord;

export interface ZoneFormInput {
  name: string;
  admin: string;
  location: string;
  pincode: string;
  description: string;
}

export interface CreateZoneInput extends ZoneFormInput {
  adminEmail: string;
}
