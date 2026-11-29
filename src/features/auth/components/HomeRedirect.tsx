import { Navigate } from "react-router-dom";
import { ROLE_DESTINATIONS, APP_ROUTES } from "../../../shared/routes/routePaths";
import { useAuth } from "../context/useAuth";

export default function HomeRedirect() {
  const { user } = useAuth();
  return (
    <Navigate
      to={user ? ROLE_DESTINATIONS[user.role] : APP_ROUTES.auth.login}
      replace
    />
  );
}
