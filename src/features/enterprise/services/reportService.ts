import API from "../../../services/http";
import type { ZoneConsumption } from "../types/zoneConsumption";
import { getZones } from "./zoneService";

export type ZoneConsumptionComparison = ZoneConsumption & { zoneName: string };

export const getZoneConsumption = () =>
  API.get<ZoneConsumption[]>("/zoneConsumption");

export async function getZoneConsumptionComparison(): Promise<ZoneConsumptionComparison[]> {
  const [consumptionResponse, zonesResponse] = await Promise.all([
    getZoneConsumption(),
    getZones(),
  ]);
  const zonesById = new Map(zonesResponse.data.map((zone) => [zone.id, zone]));

  return consumptionResponse.data.map((record) => {
    const zone = zonesById.get(record.zoneId);
    if (!zone) {
      throw new Error(`Consumption record ${record.id} references unknown zone ${record.zoneId}.`);
    }
    return { ...record, zoneName: zone.name };
  });
}