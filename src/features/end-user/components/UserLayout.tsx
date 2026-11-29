
import { NavLink, Outlet } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import "./UserLayout.css";

function UserLayout() {
  return (
    <div className="user-layout">
      <header className="user-header">
        <h2>MDMS</h2>

        <nav className="user-navigation">
          <NavLink to={APP_ROUTES.user.dashboard}>Dashboard</NavLink>
          <NavLink to={APP_ROUTES.user.bills}>Bills</NavLink>
          <NavLink to={APP_ROUTES.user.readings}>Meter Data</NavLink>
          <NavLink to={APP_ROUTES.user.notifications}>Alerts</NavLink>
          <NavLink to={APP_ROUTES.user.profile}>Profile</NavLink>
        </nav>
      </header>

      <main className="user-main">
        <Outlet />
      </main>
    </div>
  );
}

export default UserLayout;
