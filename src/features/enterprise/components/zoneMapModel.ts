/** Shared zone-map data and alert colouring (used by the Google and OpenStreetMap views). */

export interface ZoneMapMarker {
  zoneId: string;
  name: string;
  status: string;
  latitude: number;
  longitude: number;
  customerCount: number;
  monthlyConsumption: number;
  /** Unresolved critical alerts. */
  criticalAlerts: number;
  /** Alerts waiting for action (status Open). */
  openAlerts: number;
  acknowledgedAlerts: number;
}

export type AlertTone = "critical" | "open" | "clear";

export const DEFAULT_CENTER = { lat: 13.1, lng: 74.8 };

export const TONE_COLORS: Record<AlertTone, string> = {
  critical: "#dc2626",
  open: "#d97706",
  clear: "#16a34a",
};

export function alertTone(marker: ZoneMapMarker): AlertTone {
  if (marker.criticalAlerts > 0) return "critical";
  if (marker.openAlerts > 0) return "open";
  return "clear";
}

export function alertLabel(marker: ZoneMapMarker): string {
  if (marker.criticalAlerts > 0) {
    return `${marker.criticalAlerts} critical · ${marker.openAlerts} open`;
  }
  return marker.openAlerts > 0 ? `${marker.openAlerts} open alerts` : "No open alerts";
}
