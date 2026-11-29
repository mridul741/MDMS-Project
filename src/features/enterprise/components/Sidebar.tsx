
import { NavLink } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

const navigationItems = [
  { label: "Dashboard", path: APP_ROUTES.enterprise.dashboard, icon: "▦" },
  { label: "Zones", path: APP_ROUTES.enterprise.zones, icon: "⌖" },
  { label: "Meters", path: APP_ROUTES.enterprise.meters, icon: "▤" },
  { label: "Users", path: APP_ROUTES.enterprise.users, icon: "♙" },
  { label: "Reports", path: APP_ROUTES.enterprise.reports, icon: "▥" },
  { label: "Alerts", path: APP_ROUTES.enterprise.alerts, icon: "⚠" },
  { label: "Audit Logs", path: APP_ROUTES.enterprise.auditLogs, icon: "☷" },
  { label: "Settings", path: APP_ROUTES.enterprise.settings, icon: "⚙" },
];

function Sidebar() {
  return (
    <aside className="enterprise-sidebar">
      <div className="sidebar-brand">
        <div className="brand-logo">M</div>
        <div>
          <h2>MDMS</h2>
          <span>Management System</span>
        </div>
      </div>

      <div className="sidebar-section-label">WORKSPACE</div>

      <nav className="sidebar-navigation">
        {navigationItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `sidebar-link ${isActive ? "active" : ""}`
            }
          >
            <span className="sidebar-icon">{item.icon}</span>
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="status-dot" />
        Enterprise Portal
      </div>
    </aside>
  );
}

export default Sidebar;
