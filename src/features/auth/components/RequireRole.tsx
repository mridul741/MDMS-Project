import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { AuthRole } from "../types/auth";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useAuth } from "../context/useAuth";
import { getStoredUser } from "../services/authService";

export default function RequireRole({ role }: { role: AuthRole }) {
  const { user } = useAuth();
  const location = useLocation();
  const activeUser =
    user?.role === role ? user : getStoredUser();

  if (!user && !activeUser) {
    return (
      <Navigate
        to={APP_ROUTES.auth.login}
        replace
        state={{ from: location }}
      />
    );
  }

  if (!activeUser || activeUser.role !== role) {
    return <Navigate to={APP_ROUTES.utility.accessDenied} replace />;
  }

  return <Outlet />;
}
