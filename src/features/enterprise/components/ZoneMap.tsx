import { useState } from "react";
import { GoogleMap, InfoWindowF, MarkerF, useJsApiLoader } from "@react-google-maps/api";
import { MapPin } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import API from "../../../services/http";
import { usePolling } from "../../../shared/hooks/usePolling";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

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

/** Shape returned by GET /api/zones/map (ZoneMapMarkerDto). */
interface ApiZoneMarker {
  id: number | string;
  name: string;
  status: string;
  latitude?: number | null;
  longitude?: number | null;
  customerCount?: number;
  monthlyConsumptionKwh?: number;
  criticalAlertCount?: number;
  openAlertCount?: number;
  acknowledgedAlertCount?: number;
}

type AlertTone = "critical" | "open" | "clear";

const DEFAULT_CENTER = { lat: 13.1, lng: 74.8 };
const MAP_POLL_INTERVAL_MS = 30_000;
const GOOGLE_MAP_LIBRARIES: ("geocoding")[] = ["geocoding"];
const TONE_COLORS: Record<AlertTone, string> = {
  critical: "#dc2626",
  open: "#d97706",
  clear: "#16a34a",
};

const toMarker = (zone: ApiZoneMarker): ZoneMapMarker => ({
  zoneId: String(zone.id),
  name: zone.name,
  status: zone.status,
  latitude: zone.latitude ?? DEFAULT_CENTER.lat,
  longitude: zone.longitude ?? DEFAULT_CENTER.lng,
  customerCount: zone.customerCount ?? 0,
  monthlyConsumption: Number(zone.monthlyConsumptionKwh ?? 0),
  criticalAlerts: zone.criticalAlertCount ?? 0,
  openAlerts: zone.openAlertCount ?? 0,
  acknowledgedAlerts: zone.acknowledgedAlertCount ?? 0,
});

const loadMarkers = async ({ signal }: { signal: AbortSignal }) =>
  (await API.get<ApiZoneMarker[]>("/zones/map", { signal })).data.map(toMarker);

function alertTone(marker: ZoneMapMarker): AlertTone {
  if (marker.criticalAlerts > 0) return "critical";
  if (marker.openAlerts > 0) return "open";
  return "clear";
}

function alertLabel(marker: ZoneMapMarker): string {
  if (marker.criticalAlerts > 0) {
    return `${marker.criticalAlerts} critical · ${marker.openAlerts} open`;
  }
  return marker.openAlerts > 0 ? `${marker.openAlerts} open alerts` : "No open alerts";
}

function AlertBadge({ marker }: { marker: ZoneMapMarker }) {
  const tone = alertTone(marker);
  return (
    <span
      className={`zone-map-alert-badge zone-map-alert-${tone}`}
      title={`${marker.openAlerts} open, ${marker.acknowledgedAlerts} acknowledged, ${marker.criticalAlerts} critical (unresolved)`}
    >
      <i aria-hidden="true" />
      {alertLabel(marker)}
    </span>
  );
}

function ZoneMapView({
  apiKey,
  markers,
  onLocationSelect,
}: {
  apiKey: string;
  markers: ZoneMapMarker[];
  onLocationSelect: (location: { address: string; pincode: string; latitude: number; longitude: number }) => void;
}) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: "mdms-google-map-script",
    googleMapsApiKey: apiKey,
    libraries: GOOGLE_MAP_LIBRARIES,
  });
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [lookingUpAddress, setLookingUpAddress] = useState(false);
  const [selectedPosition, setSelectedPosition] = useState<google.maps.LatLngLiteral | null>(null);
  const activeMarker = markers.find((marker) => marker.zoneId === activeZoneId) ?? null;

  if (loadError) {
    return (
      <div className="page-error">
        Unable to load Google Maps. Verify your <code>VITE_GOOGLE_MAPS_API_KEY</code> in <code>.env</code>.
      </div>
    );
  }

  if (!isLoaded) {
    return <div className="page-loading">Loading Google Map...</div>;
  }

  const center =
    markers.length > 0 && markers[0].latitude && markers[0].longitude
      ? { lat: markers[0].latitude, lng: markers[0].longitude }
      : DEFAULT_CENTER;

  return (
    <div className="zone-map-view">
    <GoogleMap
      mapContainerClassName="zone-google-map"
      mapContainerStyle={{ width: "100%", height: "340px", borderRadius: "12px" }}
      center={center}
      zoom={9}
      onClick={(event) => {
        if (!event.latLng || lookingUpAddress) return;
        const latitude = event.latLng.lat();
        const longitude = event.latLng.lng();
        setSelectedPosition({ lat: latitude, lng: longitude });
        setLookingUpAddress(true);
        setLookupError("");
        new google.maps.Geocoder().geocode({ location: { lat: latitude, lng: longitude } }, (results, status) => {
          setLookingUpAddress(false);
          if (status !== "OK" || !results?.length) {
            setLookupError(status === "ZERO_RESULTS"
              ? "Google Maps found no address for that point. Try another location."
              : status === "REQUEST_DENIED"
                ? "Google denied reverse geocoding. Enable the Geocoding API for this key and check its restrictions."
                : `Google address lookup failed (${status}). Check the Geocoding API quota and key settings.`);
            return;
          }
          const components = results[0].address_components;
          const getComponent = (...types: string[]) => components.find((component) => types.some((type) => component.types.includes(type)))?.long_name ?? "";
          const address = results[0].formatted_address;
          const pincode = getComponent("postal_code");
          onLocationSelect({ address, pincode, latitude, longitude });
        });
      }}
    >
      {markers.map((marker) => {
        const tone = alertTone(marker);
        const unresolved = marker.openAlerts + marker.acknowledgedAlerts;
        return (
          <MarkerF
            key={marker.zoneId}
            position={{ lat: marker.latitude, lng: marker.longitude }}
            title={`${marker.name}: ${alertLabel(marker)}`}
            icon={{
              path: google.maps.SymbolPath.CIRCLE,
              scale: 13,
              fillColor: TONE_COLORS[tone],
              fillOpacity: 0.95,
              strokeColor: "#ffffff",
              strokeWeight: 2,
            }}
            label={{
              text: String(unresolved),
              color: "#ffffff",
              fontSize: "11px",
              fontWeight: "700",
            }}
            onClick={() => setActiveZoneId(marker.zoneId)}
            onMouseOver={() => setActiveZoneId(marker.zoneId)}
          />
        );
      })}

      {activeMarker && (
        <InfoWindowF
          position={{ lat: activeMarker.latitude, lng: activeMarker.longitude }}
          onCloseClick={() => setActiveZoneId(null)}
        >
          <div style={{ color: "#0f172a", minWidth: 190, fontSize: 12, lineHeight: 1.5 }}>
            <strong style={{ fontSize: 13 }}>{activeMarker.name}</strong> ({activeMarker.status})
            <div>Users: <strong>{activeMarker.customerCount}</strong></div>
            <div>This month: <strong>{activeMarker.monthlyConsumption.toLocaleString()} kWh</strong></div>
            <div>Open alerts: <strong>{activeMarker.openAlerts}</strong> · acknowledged <strong>{activeMarker.acknowledgedAlerts}</strong></div>
            <div style={{ color: activeMarker.criticalAlerts > 0 ? TONE_COLORS.critical : undefined }}>
              Critical (unresolved): <strong>{activeMarker.criticalAlerts}</strong>
            </div>
          </div>
        </InfoWindowF>
      )}
      {(lookingUpAddress || lookupError) && selectedPosition && (
        <InfoWindowF position={selectedPosition}>
          <div role="status" style={{ color: "#0f172a", fontSize: 12, maxWidth: 240 }}>
            {lookingUpAddress ? "Looking up address…" : lookupError}
          </div>
        </InfoWindowF>
      )}
    </GoogleMap>
    </div>
  );
}

export function ZoneMap() {
  const navigate = useNavigate();
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? "";
  const map = usePolling(loadMarkers, { intervalMs: MAP_POLL_INTERVAL_MS });
  const markers = map.data ?? [];
  const loading = map.data === undefined && map.error === null;

  return (
    <section className="command-panel" style={{ marginBottom: 22 }}>
      <div className="command-panel-heading">
        <div>
          <span className="command-section-label">REGIONAL COVERAGE</span>
          <h3>Zone Map</h3>
          <p>
            Zone markers with users, monthly consumption and alerts. Red: unresolved critical alerts ·
            amber: open alerts · green: none.
          </p>
        </div>
        <MapPin size={20} />
      </div>

      {map.error && map.data === undefined && (
        <div className="page-error">Unable to load zone map data.</div>
      )}

      {loading ? (
        <div className="page-loading">Loading zone map data...</div>
      ) : apiKey ? (
        <>
          <p className="zone-map-click-hint">Click an open point on the map to use its address for a new zone.</p>
          <ZoneMapView
            apiKey={apiKey}
            markers={markers}
            onLocationSelect={(location) => navigate(APP_ROUTES.enterprise.zones, { state: { mapLocation: location } })}
          />
          <div className="zone-map-badges">
            {markers.map((marker) => (
              <Link key={marker.zoneId} to={APP_ROUTES.enterprise.zoneDetails(marker.zoneId)} className="zone-map-badge-link">
                <strong>{marker.name}</strong>
                <AlertBadge marker={marker} />
              </Link>
            ))}
          </div>
        </>
      ) : (
        <div>
          <p className="zone-inline-message" style={{ marginBottom: 12 }}>
            Set <code>VITE_GOOGLE_MAPS_API_KEY</code> in <code>.env</code> to render interactive Google Maps. Showing live API marker metrics below:
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            {markers.map((m) => (
              <div
                key={m.zoneId}
                className={`zone-map-card zone-map-card-${alertTone(m)}`}
              >
                <strong>{m.name}</strong> <small>({m.status})</small>
                <div style={{ margin: "6px 0" }}><AlertBadge marker={m} /></div>
                <div style={{ fontSize: 12 }}>
                  <div>Coordinates: {m.latitude.toFixed(4)}, {m.longitude.toFixed(4)}</div>
                  <div>Users: <strong>{m.customerCount}</strong></div>
                  <div>This month: <strong>{m.monthlyConsumption.toLocaleString()} kWh</strong></div>
                  <div>Open alerts: <strong>{m.openAlerts}</strong> · acknowledged <strong>{m.acknowledgedAlerts}</strong></div>
                  <div>Critical (unresolved): <strong>{m.criticalAlerts}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
