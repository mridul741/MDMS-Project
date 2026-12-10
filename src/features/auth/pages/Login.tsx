import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Check, Eye, EyeOff, Lock, Mail, Zap } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES, ROLE_DESTINATIONS } from "../../../shared/routes/routePaths";
import { useAuth } from "../context/useAuth";
import { LOGOUT_REASON_KEY, logoutReasonMessage } from "../services/sessionTimeout";
import "./auth.css";

interface LoginLocationState {
  from?: { pathname?: string; search?: string; hash?: string };
  message?: string;
}

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { user, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const state = location.state as LoginLocationState | null;
  // Why the previous session ended (auto sign-out notice), shown once.
  const [signedOutNotice] = useState(() => {
    try {
      const raw = sessionStorage.getItem(LOGOUT_REASON_KEY);
      const parsed = raw ? (JSON.parse(raw) as { reason?: string; minutes?: number }) : null;
      return logoutReasonMessage(parsed?.reason ?? null, parsed?.minutes);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem(LOGOUT_REASON_KEY);
    } catch {
      // ignore
    }
  }, []);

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
        "Unable to connect to the server. Confirm the backend API is running on port 5010.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mdms-login-hero">
      <svg
        className="mdms-login-wave"
        viewBox="0 0 220 900"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M170,0 C70,220 210,430 120,660 C80,760 110,840 165,900"
          fill="none"
          stroke="url(#mdmsWaveGrad)"
          strokeWidth="3"
        />
        <defs>
          <linearGradient id="mdmsWaveGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.2" />
            <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.45" />
          </linearGradient>
        </defs>
      </svg>

      <svg
        className="mdms-login-towers"
        viewBox="0 0 600 220"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <path
          d="M0,220 L0,190 L90,180 L175,192 L285,176 L410,188 L520,178 L600,192 L600,220 Z"
          fill="rgba(5, 11, 26, 0.72)"
        />
        <g stroke="rgba(15, 23, 42, 0.85)" strokeWidth="2.5" fill="none">
          <path d="M350,184 L368,62 L386,184 M356,92 L380,92 M352,126 L384,126 M346,158 L390,158 M342,92 L394,92 M338,126 L398,126" />
          <path d="M225,186 L236,112 L247,186 M228,132 L244,132 M224,154 L248,154" />
          <path d="M135,186 L142,140 L149,186 M136,154 L148,154" />
        </g>
      </svg>

      <div className="mdms-login-container">
        <section className="mdms-login-left">
          <div className="mdms-login-brand">
            <span className="mdms-login-bolt">
              <Zap size={28} fill="currentColor" />
            </span>
            <div>
              <strong>MDMS</strong>
              <small>Smart Meter Data Management System</small>
            </div>
          </div>

          <h1 className="mdms-login-headline">
            Energy Data.
            <br />
            At Your Fingertips.
          </h1>

          <ul className="mdms-login-features">
            <li>
              <Check size={16} />
              <span>Real-Time Insights</span>
            </li>
            <li>
              <Check size={16} />
              <span>Smart Management</span>
            </li>
            <li>
              <Check size={16} />
              <span>A Sustainable Future</span>
            </li>
          </ul>
        </section>

        <section className="mdms-login-card" aria-label="Sign in">
          <div className="mdms-login-card-header">
            <h2>Welcome to MDMS</h2>
            <p>Sign in to continue</p>
          </div>

          {state?.message && (
            <p className="mdms-auth-success" role="status">
              {state.message}
            </p>
          )}
          {!state?.message && signedOutNotice && (
            <p className="mdms-auth-success" role="status">
              {signedOutNotice}
            </p>
          )}

          <form className="mdms-login-form" onSubmit={submit}>
            <div className="mdms-login-input-wrap">
              <Mail size={16} className="mdms-login-input-icon" />
              <input
                type="email"
                placeholder="Email Address"
                aria-label="Email Address"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            <div className="mdms-login-input-wrap">
              <Lock size={16} className="mdms-login-input-icon" />
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Password"
                aria-label="Password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className="mdms-auth-eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {error && (
              <p className="mdms-auth-error" role="alert">
                {error}
              </p>
            )}

            <div className="mdms-login-row">
              <label className="mdms-login-remember">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
              <Link to={APP_ROUTES.auth.forgotPassword} className="mdms-login-forgot">
                Forgot password?
              </Link>
            </div>

            <button
              className="mdms-login-submit"
              type="submit"
              disabled={submitting}
            >
              <span>{submitting ? "Signing in..." : "Sign In"}</span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div className="mdms-auth-demo-bar">
            <span>Quick Fill Demo Account</span>
            <div className="mdms-auth-demo-pills">
              <button
                type="button"
                className="mdms-auth-demo-pill"
                onClick={() => {
                  setEmail("customer01@mdms.local");
                  setPassword("Mdms@1234");
                  setError("");
                }}
              >
                End-User
              </button>
              <button
                type="button"
                className="mdms-auth-demo-pill"
                onClick={() => {
                  setEmail("zone.north@mdms.local");
                  setPassword("Mdms@1234");
                  setError("");
                }}
              >
                Zone Admin
              </button>
              <button
                type="button"
                className="mdms-auth-demo-pill"
                onClick={() => {
                  setEmail("enterprise.admin@mdms.local");
                  setPassword("Mdms@1234");
                  setError("");
                }}
              >
                Enterprise
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
