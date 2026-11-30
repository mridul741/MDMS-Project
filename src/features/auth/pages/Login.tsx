import { useState, type FormEvent, type MouseEvent } from "react";
import { ArrowRight, Building2, MapPin, UserRound } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES, ROLE_DESTINATIONS } from "../../../shared/routes/routePaths";
import type { AuthRole } from "../types/auth";
import { useAuth } from "../context/useAuth";
import AuthPageShell from "./AuthPageShell";

interface LoginLocationState {
  from?: { pathname?: string };
  message?: string;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loadingRole, setLoadingRole] = useState<AuthRole | null>(null);
  const [error, setError] = useState("");
  const { user, login, switchRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as LoginLocationState | null;

  if (user) {
    return <Navigate to={ROLE_DESTINATIONS[user.role]} replace />;
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    try {
      const authenticatedUser = login(email, password);
      if (!authenticatedUser) {
        setError("Email or password is incorrect.");
        return;
      }

      navigate(
        state?.from?.pathname ?? ROLE_DESTINATIONS[authenticatedUser.role],
      );
    } catch (cause) {
      console.error("Unable to sign in.", cause);
      setError("Sign in failed. Please try again.");
    }
  };

  const chooseRole = (role: AuthRole, event: MouseEvent<HTMLAnchorElement>) => {
    if (loadingRole !== null) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    setError("");
    setLoadingRole(role);
    try {
      switchRole(role);
      navigate(ROLE_DESTINATIONS[role]);
    } catch (cause) {
      console.error("Unable to open the selected demo workspace.", cause);
      event.preventDefault();
      setLoadingRole(null);
      setError("Unable to open this workspace. Please try again.");
    }
  };

  return (
    <AuthPageShell title="Welcome back" description="Sign in to continue to your MDMS workspace.">
      {state?.message && <p className="mdms-auth-success" role="status">{state.message}</p>}
      <form className="mdms-auth-form" onSubmit={submit}>
        <label>
          Email address
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        {error && <p className="mdms-auth-error" role="alert">{error}</p>}
        <div className="mdms-auth-form-links">
          <Link to={APP_ROUTES.auth.forgotPassword}>Forgot password?</Link>
        </div>
        <button className="mdms-auth-submit" type="submit">Sign in</button>
      </form>

      <div className="mdms-auth-role-section">
        <p>Or continue directly to a workspace</p>
        <div className="mdms-auth-role-list">
          <a
            className="mdms-auth-role"
            href={ROLE_DESTINATIONS["end-user"]}
            onClick={(event) => chooseRole("end-user", event)}
            aria-disabled={loadingRole !== null}
          >
            <UserRound size={20} aria-hidden="true" />
            <span><strong>End-user</strong><small>Customer dashboard</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </a>
          <a
            className="mdms-auth-role"
            href={ROLE_DESTINATIONS.zone}
            onClick={(event) => chooseRole("zone", event)}
            aria-disabled={loadingRole !== null}
          >
            <MapPin size={20} aria-hidden="true" />
            <span><strong>Zone Administrator</strong><small>Zone operations dashboard</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </a>
          <a
            className="mdms-auth-role"
            href={ROLE_DESTINATIONS.enterprise}
            onClick={(event) => chooseRole("enterprise", event)}
            aria-disabled={loadingRole !== null}
          >
            <Building2 size={20} aria-hidden="true" />
            <span><strong>Enterprise Administrator</strong><small>Enterprise dashboard</small></span>
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </div>
      {loadingRole && <p className="mdms-auth-success" role="status">Opening workspace…</p>}
    </AuthPageShell>
  );
}
