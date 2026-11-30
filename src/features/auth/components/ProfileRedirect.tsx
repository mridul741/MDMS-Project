import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { getStoredUser } from "../services/authService";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

const profileRoutes = {
  "end-user": APP_ROUTES.user.profile,
  zone: APP_ROUTES.zone.profile,
  enterprise: APP_ROUTES.enterprise.profile,
} as const;

export default function ProfileRedirect() {
  const { user } = useAuth();
  const location = useLocation();
  const activeUser = user ?? getStoredUser();

  if (!activeUser) {
    return <Navigate to={APP_ROUTES.auth.login} replace state={{ from: location }} />;
  }

  return <Navigate to={profileRoutes[activeUser.role]} replace />;
}
