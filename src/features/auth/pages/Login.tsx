import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES, ROLE_DESTINATIONS } from "../../../shared/routes/routePaths";
import { useAuth } from "../context/useAuth";
import AuthPageShell from "./AuthPageShell";

interface LoginLocationState {
  from?: { pathname?: string; search?: string; hash?: string };
  message?: string;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { user, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as LoginLocationState | null;

  if (user) {
    return <Navigate to={ROLE_DESTINATIONS[user.role]} replace />;
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError("");
    setSubmitting(true);

    try {
      const result = await login(email, password);
      if (!result.ok) {
        setError(result.message);
        return;
      }

      const targetFrom = state?.from?.pathname
        ? `${state.from.pathname}${state.from.search ?? ""}${state.from.hash ?? ""}`
        : ROLE_DESTINATIONS[result.user.role];

      navigate(targetFrom, { replace: true });
    } catch (cause) {
      console.error("Unable to sign in.", cause);
      setError(
        "Unable to connect to the server. Confirm JSON Server is running on port 3000.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      title="Welcome back"
      description="Sign in to continue to your MDMS workspace."
    >
      {state?.message && (
        <p className="mdms-auth-success" role="status">
          {state.message}
        </p>
      )}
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
        {error && (
          <p className="mdms-auth-error" role="alert">
            {error}
          </p>
        )}
        <div className="mdms-auth-form-links">
          <Link to={APP_ROUTES.auth.forgotPassword}>Forgot password?</Link>
        </div>
        <button
          className="mdms-auth-submit"
          type="submit"
          disabled={submitting}
        >
          {submitting ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </AuthPageShell>
  );
}
