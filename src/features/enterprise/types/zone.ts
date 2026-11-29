
import type { ZoneRecord } from "../../../shared/contracts/data";

export type ZoneStatus = ZoneRecord["status"];
export type Zone = ZoneRecord;

export interface CreateZoneInput {
  name: string;
  admin: string;
  location: string;
  pincode: string;
  description: string;
}
