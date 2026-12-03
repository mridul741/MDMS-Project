import { useState, type FormEvent } from "react";
import { AtSign } from "lucide-react";
import { Link } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { useToast } from "../../../shared/components/useToast";
import { requestPasswordReset } from "../services/authService";
import AuthPageShell from "./AuthPageShell";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  const sendReset = async (targetEmail: string) => {
    setError("");
    setSubmitting(true);
    try {
      await requestPasswordReset(targetEmail);
      setSubmittedEmail(targetEmail.trim());
      toast.info("If an account matches that email, a reset link has been sent.");
    } catch (cause) {
      console.error("Unable to start password reset.", cause);
      setError("Unable to send reset request. Confirm the backend API is running.");
    } finally {
      setSubmitting(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    await sendReset(email);
  };

  if (submittedEmail) {
    return (
      <AuthPageShell
        title="Check your email"
        description="Follow the link in the email to reset your password."
      >
        <div style={{ display: "grid", justifyItems: "center", textAlign: "center", gap: "12px" }}>
          <span
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              background: "#edf2ff",
              color: "#4268d5",
            }}
          >
            <AtSign size={24} aria-hidden="true" />
          </span>
          <p style={{ margin: 0, fontSize: "13px", color: "#344054" }}>
            We sent a reset link to <strong>{submittedEmail}</strong>
          </p>
          <p style={{ margin: 0, fontSize: "12px", color: "#788397" }}>
            The link is valid for 30 minutes and can be used only once.
          </p>
          {error && <p className="mdms-auth-error" role="alert">{error}</p>}
          <button
            type="button"
            className="mdms-auth-submit"
            style={{ width: "100%" }}
            disabled={submitting}
            onClick={() => void sendReset(submittedEmail)}
          >
            {submitting ? "Sending..." : "Resend email"}
          </button>
          <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.login}>
            Back to Login
          </Link>
          <Link
            className="mdms-auth-back-link"
            to={APP_ROUTES.auth.devMailbox}
            style={{ fontSize: "11px", color: "#667085" }}
          >
            Open Dev Mailbox (/dev/mailbox)
          </Link>
        </div>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell
      title="Reset your password"
      description="Enter your email address and we will send you a reset link."
    >
      <form className="mdms-auth-form" onSubmit={submit}>
        <label>
          Email address
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        {error && <p className="mdms-auth-error" role="alert">{error}</p>}
        <button className="mdms-auth-submit" type="submit" disabled={submitting}>
          {submitting ? "Sending reset link..." : "Send reset link"}
        </button>
      </form>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: "14px" }}>
        <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.login}>
          Back to sign in
        </Link>
        <Link
          className="mdms-auth-back-link"
          to={APP_ROUTES.auth.devMailbox}
          style={{ color: "#667085" }}
        >
          Dev Mailbox
        </Link>
      </div>
    </AuthPageShell>
  );
}
