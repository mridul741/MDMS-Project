import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { createPasswordResetToken } from "../services/authService";
import AuthPageShell from "./AuthPageShell";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setResetToken("");

    try {
      const token = createPasswordResetToken(email);
      setResetToken(token ?? "");
      setMessage(
        "If the address belongs to a demo account, a password reset link is ready below.",
      );
    } catch (cause) {
      console.error("Unable to create a password reset link.", cause);
      setError("Unable to start password reset. Please try again.");
    }
  };

  return (
    <AuthPageShell title="Reset your password" description="Enter your demo account email to continue.">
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
        {message && <p className="mdms-auth-success" role="status">{message}</p>}
        {resetToken && (
          <Link
            className="mdms-auth-reset-link"
            to={APP_ROUTES.auth.resetPasswordForToken(resetToken)}
          >
            Continue to password reset
          </Link>
        )}
        {error && <p className="mdms-auth-error" role="alert">{error}</p>}
        <button className="mdms-auth-submit" type="submit">Create reset link</button>
      </form>
      <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.login}>Back to sign in</Link>
    </AuthPageShell>
  );
}
