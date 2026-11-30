
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DataTable } from "../../../shared/components/SharedComponents";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

import { getZoneById } from "../services/zoneService";
import { getEndUsersByZone } from "../services/endUserService";
import { getMetersByZone } from "../services/meterService";

import type { Zone } from "../types/zone";
import type { EndUser } from "../types/endUser";
import type { Meter } from "../types/meter";

type ActiveTab = "meters" | "users";

function ZoneDetails() {
  const { zoneId } = useParams<{ zoneId: string }>();

  const [zone, setZone] = useState<Zone | null>(null);
  const [endUsers, setEndUsers] = useState<EndUser[]>([]);
  const [meters, setMeters] = useState<Meter[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("meters");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!zoneId) return;

    let isMounted = true;

    const loadZoneDetails = async () => {
      try {
        setLoading(true);
        setError("");

        const [
          zoneResponse,
          usersResponse,
          metersResponse,
        ] = await Promise.all([
          getZoneById(zoneId),
          getEndUsersByZone(zoneId),
          getMetersByZone(zoneId),
        ]);

        if (!isMounted) return;

        setZone(zoneResponse.data);
        setEndUsers(usersResponse.data);
        setMeters(metersResponse.data);
      } catch (err: unknown) {
        console.error(err);

        if (isMounted) {
          setError("Unable to load zone information. Please try again.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadZoneDetails();

    return () => {
      isMounted = false;
    };
  }, [zoneId]);

  // Handle missing route parameter
  if (!zoneId) {
    return (
      <div className="zone-details-error">
        <p>Zone ID is missing.</p>
        <Link to={APP_ROUTES.enterprise.zones}>Back to Zones</Link>
      </div>
    );
  }

  if (loading) {
    return <p>Loading zone details...</p>;
  }

  if (error || !zone) {
    return (
      <div className="zone-details-error">
        <p>{error || "Zone not found."}</p>
        <Link to={APP_ROUTES.enterprise.zones}>Back to Zones</Link>
      </div>
    );
  }

  return (
    <div className="enterprise-dashboard">
      {/* Breadcrumb */}
      <div className="zone-details-breadcrumb">
        <Link to={APP_ROUTES.enterprise.zones}>Zones</Link>
        <span>/</span>
        <span>{zone.name}</span>
      </div>

      {/* Page Heading */}
      <div className="page-heading">
        <div>
          <h2>{zone.name}</h2>
          <p>View distribution zone information and assigned resources.</p>
        </div>

        <span
          className={`zone-status ${
            zone.status === "Active" ? "active" : "inactive"
          }`}
        >
          {zone.status}
        </span>
      </div>

      {/* Zone Information */}
      <section className="zone-info-card">
        <div className="zone-info-heading">
          <div>
            <span className="zone-info-label">ZONE ID</span>
            <h3>{zone.id}</h3>
          </div>

          <div className="zone-location-icon">⌖</div>
        </div>

        <div className="zone-info-grid">
          <div className="zone-info-item">
            <span>Zone Name</span>
            <strong>{zone.name}</strong>
          </div>

          <div className="zone-info-item">
            <span>Zone Administrator</span>
            <strong>{zone.admin}</strong>
          </div>

          <div className="zone-info-item">
            <span>Location</span>
            <strong>{zone.location}</strong>
          </div>

          <div className="zone-info-item">
            <span>Pincode</span>
            <strong>{zone.pincode || "Not provided"}</strong>
          </div>

          <div className="zone-info-item">
            <span>Total End Users</span>
            <strong>{endUsers.length}</strong>
          </div>

          <div className="zone-info-item">
            <span>Total Meters</span>
            <strong>{meters.length}</strong>
          </div>

          <div className="zone-info-item full-width">
            <span>Description</span>
            <strong>
              {zone.description || "No description available"}
            </strong>
          </div>
        </div>
      </section>

      {/* Meters and End Users */}
      <section className="zone-resources-card">
        <div className="zone-tabs">
          <button
            type="button"
            className={activeTab === "meters" ? "active" : ""}
            onClick={() => setActiveTab("meters")}
          >
            Meters ({meters.length})
          </button>

          <button
            type="button"
            className={activeTab === "users" ? "active" : ""}
            onClick={() => setActiveTab("users")}
          >
            End Users ({endUsers.length})
          </button>
        </div>

        {/* Meters Tab */}
        {activeTab === "meters" && (
          <div className="zone-tab-content">
            <h3>Zone Meters</h3>
            <p>All meters registered under {zone.name}.</p>

            <DataTable
              data={meters}
              getRowKey={(meter) => meter.id}
              ariaLabel="Meters in this zone"
              scrollClassName="table-scroll"
              tableClassName="zones-table"
              hidePagination
              emptyTitle="No meters found"
              emptyDescription="No meters are registered in this zone."
              columns={[
                { id: "meter-id", header: "Meter ID", render: (meter) => meter.id },
                { id: "meter-number", header: "Meter Number", render: (meter) => <strong>{meter.meterNumber}</strong> },
                { id: "meter-type", header: "Meter Type", render: (meter) => meter.type },
                { id: "end-user-id", header: "End User ID", render: (meter) => meter.endUserId },
                {
                  id: "status",
                  header: "Status",
                  render: (meter) => (
                    <span className={`zone-status ${meter.status === "Active" ? "active" : "inactive"}`}>
                      {meter.status}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        )}

        {/* End Users Tab */}
        {activeTab === "users" && (
          <div className="zone-tab-content">
            <h3>Zone End Users</h3>
            <p>All end users registered under {zone.name}.</p>

            <DataTable
              data={endUsers}
              getRowKey={(user) => user.id}
              ariaLabel="End users in this zone"
              scrollClassName="table-scroll"
              tableClassName="zones-table"
              hidePagination
              emptyTitle="No end users found"
              emptyDescription="No end users are registered in this zone."
              columns={[
                { id: "user-id", header: "User ID", render: (user) => user.id },
                { id: "name", header: "Name", render: (user) => <strong>{user.name}</strong> },
                { id: "email", header: "Email", render: (user) => user.email },
                {
                  id: "status",
                  header: "Status",
                  render: (user) => (
                    <span className={`zone-status ${user.status === "Active" ? "active" : "inactive"}`}>
                      {user.status}
                    </span>
                  ),
                },
              ]}
            />
          </div>
        )}
      </section>

      <Link className="back-to-zones" to={APP_ROUTES.enterprise.zones}>
        ← Back to All Zones
      </Link>
    </div>
  );
}

export default ZoneDetails;
