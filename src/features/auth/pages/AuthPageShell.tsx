import type { ReactNode } from "react";
import { Zap } from "lucide-react";
import "./auth.css";

export default function AuthPageShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="mdms-auth-page">
      <section className="mdms-auth-card">
        <header className="mdms-auth-brand">
          <span><Zap size={24} fill="currentColor" /></span>
          <strong>MDMS</strong>
          <small>Meter Data Management System</small>
        </header>
        <div className="mdms-auth-heading">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {children}
        <footer className="mdms-auth-footer">Phase 1 demonstration</footer>
      </section>
    </main>
  );
}
