import { useEffect, useState } from "react";
import { GoogleMap, InfoWindowF, MarkerF, useJsApiLoader } from "@react-google-maps/api";
import { MapPin } from "lucide-react";
import API from "../../../services/http";

export interface ZoneMapMarker {
  zoneId: number | string;
  name: string;
  status: string;
  latitude: number;
  longitude: number;
  customerCount?: number;
  userCount?: number;
  monthlyConsumption: number;
  criticalAlerts: number;
}

const DEFAULT_CENTER = { lat: 13.1, lng: 74.8 };

function ZoneMapView({
  apiKey,
  markers,
}: {
  apiKey: string;
  markers: ZoneMapMarker[];
}) {
  const { isLoaded, loadError } = useJsApiLoader({
    id: "mdms-google-map-script",
    googleMapsApiKey: apiKey,
  });
  const [activeMarker, setActiveMarker] = useState<ZoneMapMarker | null>(null);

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
    <GoogleMap
      mapContainerStyle={{ width: "100%", height: "340px", borderRadius: "12px" }}
      center={center}
      zoom={9}
    >
      {markers.map((marker) => (
        <MarkerF
          key={String(marker.zoneId)}
          position={{ lat: marker.latitude, lng: marker.longitude }}
          onClick={() => setActiveMarker(marker)}
          onMouseOver={() => setActiveMarker(marker)}
        />
      ))}

      {activeMarker && (
        <InfoWindowF
          position={{ lat: activeMarker.latitude, lng: activeMarker.longitude }}
          onCloseClick={() => setActiveMarker(null)}
        >
          <div style={{ color: "#0f172a", minWidth: 180, fontSize: 12, lineHeight: 1.5 }}>
            <strong style={{ fontSize: 13 }}>{activeMarker.name}</strong> ({activeMarker.status})
            <div>Users: <strong>{activeMarker.customerCount ?? activeMarker.userCount ?? 0}</strong></div>
            <div>This month: <strong>{Number(activeMarker.monthlyConsumption).toLocaleString()} kWh</strong></div>
            <div>Critical alerts: <strong>{activeMarker.criticalAlerts}</strong></div>
          </div>
        </InfoWindowF>
      )}
    </GoogleMap>
  );
}

export function ZoneMap() {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? "";
  const [markers, setMarkers] = useState<ZoneMapMarker[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    API.get<ZoneMapMarker[]>("/zones/map")
      .then((res) => {
        if (active) setMarkers(res.data);
      })
      .catch(() => {
        API.get<Array<{
          id: string;
          name: string;
          status: string;
          latitude?: number;
          longitude?: number;
          userCount?: number;
          monthlyConsumption?: number;
          criticalAlerts?: number;
        }>>("/zones")
          .then((res) => {
            if (!active) return;
            setMarkers(
              res.data.map((z) => ({
                zoneId: z.id,
                name: z.name,
                status: z.status,
                latitude: z.latitude ?? 13.1,
                longitude: z.longitude ?? 74.8,
                userCount: z.userCount ?? 0,
                monthlyConsumption: z.monthlyConsumption ?? 0,
                criticalAlerts: z.criticalAlerts ?? 0,
              })),
            );
          })
          .catch(() => {});
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="command-panel" style={{ marginBottom: 22 }}>
      <div className="command-panel-heading">
        <div>
          <span className="command-section-label">REGIONAL COVERAGE</span>
          <h3>Zone Map</h3>
          <p>Live zone markers with users, monthly consumption, and critical alerts.</p>
        </div>
        <MapPin size={20} />
      </div>

      {loading ? (
        <div className="page-loading">Loading zone map data...</div>
      ) : apiKey ? (
        <ZoneMapView apiKey={apiKey} markers={markers} />
      ) : (
        <div>
          <p className="zone-inline-message" style={{ marginBottom: 12 }}>
            Set <code>VITE_GOOGLE_MAPS_API_KEY</code> in <code>.env</code> to render interactive Google Maps. Showing live API marker metrics below:
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            {markers.map((m) => (
              <div key={String(m.zoneId)} style={{ padding: 12, borderRadius: 10, border: "1px solid var(--mdms-border)" }}>
                <strong>{m.name}</strong> <small>({m.status})</small>
                <div style={{ fontSize: 12, marginTop: 6 }}>
                  <div>Coordinates: {m.latitude.toFixed(4)}, {m.longitude.toFixed(4)}</div>
                  <div>Users: <strong>{m.customerCount ?? m.userCount ?? 0}</strong></div>
                  <div>This month: <strong>{Number(m.monthlyConsumption).toLocaleString()} kWh</strong></div>
                  <div>Critical alerts: <strong>{m.criticalAlerts}</strong></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
