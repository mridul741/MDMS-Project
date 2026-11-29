import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { resetPassword } from "../services/authService";
import AuthPageShell from "./AuthPageShell";

export default function ResetPassword() {
  const { token = "" } = useParams<{ token: string }>();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    try {
      if (!resetPassword(token, password)) {
        setError("This reset link is invalid or has expired. Request a new one.");
        return;
      }
      navigate(APP_ROUTES.auth.login, {
        replace: true,
        state: { message: "Password updated. Sign in with your new password." },
      });
    } catch (cause) {
      console.error("Unable to reset the demo password.", cause);
      setError("Unable to reset the password. Please request a new link.");
    }
  };

  return (
    <AuthPageShell title="Choose a new password" description="Use at least eight characters for your new password.">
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
        <button className="mdms-auth-submit" type="submit">Update password</button>
      </form>
      <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.forgotPassword}>Request another link</Link>
    </AuthPageShell>
  );
}
