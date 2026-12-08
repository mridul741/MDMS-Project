import { useEffect, useState } from "react";
import { ArrowLeft, Mail, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { getMails, type MailRecord } from "../../../shared/services/emailService";
import { APP_ROUTES } from "../../../shared/routes/routePaths";

export default function DevMailbox() {
  const [mails, setMails] = useState<MailRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadMails = async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError("");
    try {
      const items = await getMails();
      setMails(items);
    } catch (cause) {
      console.error("Unable to load dev mailbox.", cause);
      setError("Unable to load mailbox. Confirm the backend API is running on port 5010.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    getMails()
      .then((items) => {
        if (active) setMails(items);
      })
      .catch((cause: unknown) => {
        console.error("Unable to load dev mailbox.", cause);
        if (active) {
          setError("Unable to load mailbox. Confirm the backend API is running on port 5010.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mdms-auth-page" style={{ alignItems: "start", paddingTop: "36px" }}>
      <section className="mdms-auth-card" style={{ width: "min(100%, 760px)", marginInline: "auto", overflow: "hidden" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "12px",
            marginBottom: "20px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Mail size={22} aria-hidden="true" />
            <div>
              <h1 style={{ margin: 0, fontSize: "20px" }}>Dev Mailbox</h1>
              <p style={{ margin: 0, fontSize: "12px", color: "#788397" }}>
                Simulated outgoing emails stored in PostgreSQL (`/api/mails`).
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => void loadMails()}
              className="mdms-auth-submit"
              style={{ minHeight: "36px", padding: "0 12px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <Link className="mdms-auth-back-link" to={APP_ROUTES.auth.login} style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
              <ArrowLeft size={14} /> Login
            </Link>
          </div>
        </div>

        {loading && <p style={{ fontSize: "13px", color: "#788397" }}>Loading emails...</p>}
        {error && <p className="mdms-auth-error" role="alert">{error}</p>}

        {!loading && !error && mails.length === 0 && (
          <p style={{ fontSize: "13px", color: "#788397" }}>
            No emails have been sent yet. Trigger a password reset or create a customer/zone admin to see emails here.
          </p>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "12px" }}>
          {mails.map((mail) => (
            <article
              key={mail.id}
              style={{
                border: "1px solid #dce2ec",
                borderRadius: "10px",
                padding: "14px 16px",
                background: "#f9fbff",
                minWidth: 0,
                overflowWrap: "anywhere",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", marginBottom: "6px" }}>
                <strong style={{ fontSize: "14px", color: "#202b3c" }}>{mail.subject}</strong>
                <span style={{ fontSize: "11px", color: "#788397" }}>
                  {new Date(mail.createdAt).toLocaleString("en-IN")}
                </span>
              </div>
              <div style={{ fontSize: "12px", color: "#475467", marginBottom: "8px" }}>
                <strong>To:</strong> {mail.to} · <strong>Type:</strong> {mail.type}
              </div>
              <pre
                style={{
                  margin: "0 0 10px",
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  wordBreak: "break-word",
                  fontFamily: "inherit",
                  fontSize: "13px",
                  color: "#344054",
                  lineHeight: 1.5,
                }}
              >
                {mail.body}
              </pre>
              {mail.link && (
                <Link
                  className="mdms-auth-reset-link"
                  to={mail.link}
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: "#3155bd",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    display: "inline-block",
                    maxWidth: "100%",
                  }}
                >
                  Open reset link
                </Link>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
