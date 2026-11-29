import { ArrowLeft, Clock3, Home, ShieldX, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { APP_ROUTES } from "./routePaths";

function UtilityPage({
  code,
  title,
  description,
  icon: Icon,
  linkLabel = "Return to home",
}: {
  code: string;
  title: string;
  description: string;
  icon: typeof TriangleAlert;
  linkLabel?: string;
}) {
  return (
    <main className="mdms-utility-page">
      <section className="mdms-utility-card">
        <span className="mdms-utility-icon"><Icon size={26} aria-hidden="true" /></span>
        <p className="mdms-utility-code">{code}</p>
        <h1>{title}</h1>
        <p>{description}</p>
        <Link className="mdms-utility-link" to={APP_ROUTES.home}>
          {code === "403" ? <ArrowLeft size={16} /> : <Home size={16} />}
          {linkLabel}
        </Link>
      </section>
    </main>
  );
}

export function NotFoundPage() {
  return (
    <UtilityPage
      code="404"
      title="Page not found"
      description="The page may have moved, or the address may be incorrect."
      icon={TriangleAlert}
    />
  );
}

export function MaintenancePage() {
  return (
    <UtilityPage
      code="503"
      title="We'll be back soon"
      description="MDMS is temporarily unavailable while scheduled maintenance is in progress."
      icon={Clock3}
    />
  );
}

export function AccessDeniedPage() {
  return (
    <UtilityPage
      code="403"
      title="Access denied"
      description="You do not have permission to view this page. Contact your administrator if you think this is a mistake."
      icon={ShieldX}
      linkLabel="Go to dashboard"
    />
  );
}
