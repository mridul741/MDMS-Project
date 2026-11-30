import { Link } from "react-router-dom";
import { AccountIdentity, ErrorState, PageHeading } from "../components/SharedComponents";
import { useAuth } from "../../features/auth/context/useAuth";
import { APP_ROUTES } from "../routes/routePaths";
import "./AccountProfilePage.css";

const roleLabels = {
  zone: "Zone administrator",
  enterprise: "Enterprise administrator",
} as const;

export default function AccountProfilePage({
  role,
}: {
  role: keyof typeof roleLabels;
}) {
  const { user } = useAuth();

  if (!user || user.role !== role) {
    return (
      <ErrorState
        title="Profile unavailable"
        description="The signed-in demo account does not match this workspace."
      />
    );
  }

  const settingsPath = role === "zone"
    ? APP_ROUTES.zone.settings
    : APP_ROUTES.enterprise.settings;

  return (
    <div className="account-profile-page">
      <PageHeading
        title="Profile"
        description="Review the account identity used for this workspace."
      />
      <section className="account-profile-card">
        <AccountIdentity name={user.name} role={roleLabels[role]} />
        <dl className="account-profile-details">
          <div>
            <dt>Email address</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt>Workspace access</dt>
            <dd>{roleLabels[role]}</dd>
          </div>
        </dl>
        <p className="account-profile-note">
          Demo administrator profiles are read-only in Phase 1. Workspace configuration remains in Settings.
        </p>
        <Link className="account-profile-settings-link" to={settingsPath}>
          Open workspace settings
        </Link>
      </section>
    </div>
  );
}
