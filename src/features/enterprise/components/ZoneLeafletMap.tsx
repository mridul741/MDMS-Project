import { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import { latLngBounds } from "leaflet";
import "leaflet/dist/leaflet.css";
import { Link } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import {
  DEFAULT_CENTER,
  TONE_COLORS,
  alertLabel,
  alertTone,
  type ZoneMapMarker,
} from "./zoneMapModel";

/** Fits the view to all zone markers (once per set of zones). */
function FitToZones({ markers }: { markers: ZoneMapMarker[] }) {
  const map = useMap();
  const key = markers.map((m) => `${m.zoneId}:${m.latitude},${m.longitude}`).join("|");

  useEffect(() => {
    if (markers.length === 0) return;
    if (markers.length === 1) {
      map.setView([markers[0].latitude, markers[0].longitude], 10);
      return;
    }
    map.fitBounds(
      latLngBounds(markers.map((m) => [m.latitude, m.longitude] as [number, number])),
      { padding: [40, 40], maxZoom: 10 },
    );
    // Re-fit only when the zones or their coordinates change, not on every alert refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);

  return null;
}

/**
 * Interactive zone map on OpenStreetMap tiles (no API key needed). Each zone is a circle
 * coloured by its alerts — red: unresolved critical, amber: open, green: none — sized by
 * the number of unresolved alerts, with details on hover / click.
 */
export function ZoneLeafletMap({ markers }: { markers: ZoneMapMarker[] }) {
  return (
    <MapContainer
      className="zone-leaflet-map"
      center={[DEFAULT_CENTER.lat, DEFAULT_CENTER.lng]}
      zoom={5}
      scrollWheelZoom={false}
      aria-label="Map of distribution zones"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={18}
      />
      <FitToZones markers={markers} />
      {markers.map((marker) => {
        const tone = alertTone(marker);
        const unresolved = marker.openAlerts + marker.acknowledgedAlerts;
        return (
          <CircleMarker
            key={marker.zoneId}
            center={[marker.latitude, marker.longitude]}
            radius={Math.min(26, 11 + Math.sqrt(unresolved) * 2)}
            pathOptions={{
              color: "#ffffff",
              weight: 2,
              fillColor: TONE_COLORS[tone],
              fillOpacity: 0.85,
            }}
          >
            <Tooltip direction="top" offset={[0, -10]}>
              <strong>{marker.name}</strong> — {alertLabel(marker)}
            </Tooltip>
            <Popup>
              <div className="zone-leaflet-popup">
                <strong>{marker.name}</strong> <small>({marker.status})</small>
                <div>Users: <b>{marker.customerCount}</b></div>
                <div>This month: <b>{marker.monthlyConsumption.toLocaleString()} kWh</b></div>
                <div>Open alerts: <b>{marker.openAlerts}</b> · acknowledged <b>{marker.acknowledgedAlerts}</b></div>
                <div style={{ color: marker.criticalAlerts > 0 ? TONE_COLORS.critical : undefined }}>
                  Critical (unresolved): <b>{marker.criticalAlerts}</b>
                </div>
                <Link to={APP_ROUTES.enterprise.zoneDetails(marker.zoneId)}>Open zone →</Link>
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
