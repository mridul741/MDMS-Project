import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useToast } from "../../../shared/components/useToast";
import {
  completePasswordReset,
  validateResetToken,
} from "../services/authService";
import AuthPageShell from "./AuthPageShell";

export default function ResetPassword() {
  const { token = "" } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const email = searchParams.get("email") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [validationState, setValidationState] = useState<{
    token: string;
    error: string;
  } | null>(null);
  const checking = validationState?.token !== token;
  const tokenError = validationState?.token === token ? validationState.error : "";
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();

  useEffect(() => {
    let active = true;

    validateResetToken(token)
      .then((result) => {
        if (!active) return;
        setValidationState({
          token,
          error: result.valid
            ? ""
            : result.reason ?? "This reset link is invalid or has expired.",
        });
      })
      .catch((cause: unknown) => {
        console.error("Unable to validate reset token.", cause);
        if (active) {
          setValidationState({
            token,
            error: "Unable to verify reset link. Confirm the backend API is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError("");

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await completePasswordReset(token, password, email);
      if (!result.ok) {
        setError(result.message);
        return;
      }

      toast.success(result.message);
      navigate(APP_ROUTES.auth.login, {
        replace: true,
        state: { message: result.message },
      });
    } catch (cause) {
      console.error("Unable to reset password.", cause);
      setError("Unable to reset the password. Please request a new link.");
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <AuthPageShell
        title="Verifying reset link"
        description="Please wait while we validate your password reset link."
      >
        <p style={{ fontSize: "13px", color: "#788397", margin: 0 }}>
          Checking token...
        </p>
      </AuthPageShell>
    );
  }

  if (tokenError) {
    return (
      <AuthPageShell
        title="Reset link unavailable"
        description="This password reset link cannot be used."
      >
        <p className="mdms-auth-error" role="alert" style={{ marginBottom: "16px" }}>
          {tokenError}
        </p>
        <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
          <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.forgotPassword}>
            Request a new reset link
          </Link>
          <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.login}>
            Back to Login
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Choose a new password"
      description="Use at least eight characters for your new password."
    >
      <form className="mdms-auth-form" onSubmit={submit}>
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <label>
          Confirm new password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            required
          />
        </label>
        {error && <p className="mdms-auth-error" role="alert">{error}</p>}
        <button className="mdms-auth-submit" type="submit" disabled={submitting}>
          {submitting ? "Updating password..." : "Update password"}
        </button>
      </form>
      <Link
        className="mdms-auth-back-link"
        to={APP_ROUTES.auth.forgotPassword}
        style={{ display: "inline-block", marginTop: "14px" }}
      >
        Request another link
      </Link>
    </AuthPageShell>
  );
}
