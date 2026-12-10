import { useEffect, useState, type FormEvent } from "react";
import {
  Bell,
  Database,
  Globe2,
  Save,
  ShieldCheck,
} from "lucide-react";
import { useToast } from "../../../shared/components/useToast";
import { invalidateEnterpriseLocale } from "../../../shared/hooks/useEnterpriseLocale";
import {
  DATE_FORMATS,
  DEFAULT_DISPLAY_LOCALE,
  formatDate,
  type DateFormat,
} from "../../../shared/utils/dateTimeFormat";
import {
  getEnterpriseSettings,
  updateEnterpriseSettings,
} from "../services/settingsService";

interface EditableSettings {
  dataRetentionDays: number;
  autoLogoutMinutes: number;
  auditLogRetentionDays: number;
  timeZone: string;
  defaultLanguage: string;
  currency: string;
  dateFormat: DateFormat;
  defaultEmailNotifications: boolean;
  defaultSmsNotifications: boolean;
}

/** Fixed sample date for the format previews. */
const DATE_FORMAT_EXAMPLE = new Date("2026-12-31T06:30:00Z");

const defaultSettings: EditableSettings = {
  dataRetentionDays: 365,
  autoLogoutMinutes: 30,
  auditLogRetentionDays: 365,
  timeZone: "Asia/Kolkata",
  defaultLanguage: "en-IN",
  currency: "INR",
  dateFormat: "DD MMM YYYY",
  defaultEmailNotifications: true,
  defaultSmsNotifications: false,
};

function Settings() {
  const toast = useToast();
  const [form, setForm] = useState<EditableSettings>(defaultSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let isMounted = true;
    getEnterpriseSettings()
      .then((response) => {
        if (!isMounted) return;
        const raw = response.data as unknown as Record<string, unknown>;
        const dataRetention = raw.dataRetention as Record<string, number> | undefined;
        const security = raw.security as Record<string, number> | undefined;
        const localisation = raw.localisation as Record<string, string> | undefined;
        const notifications = raw.notifications as Record<string, boolean> | undefined;

        setForm({
          dataRetentionDays: Number(
            raw.dataRetentionDays ?? dataRetention?.meterDataRetentionDays ?? 365,
          ),
          autoLogoutMinutes: Number(
            raw.autoLogoutMinutes ?? security?.autoLogoutMinutes ?? 30,
          ),
          auditLogRetentionDays: Number(
            raw.auditLogRetentionDays ?? dataRetention?.auditLogRetentionDays ?? 365,
          ),
          timeZone: String(raw.timeZone ?? localisation?.timezone ?? "Asia/Kolkata"),
          defaultLanguage: String(
            raw.defaultLanguage ?? localisation?.language ?? "en-IN",
          ),
          currency: String(raw.currency ?? localisation?.currency ?? "INR"),
          dateFormat: (DATE_FORMATS as readonly string[]).includes(String(raw.dateFormat))
            ? (raw.dateFormat as DateFormat)
            : "DD MMM YYYY",
          defaultEmailNotifications: Boolean(
            raw.defaultEmailNotifications ?? notifications?.emailNotifications ?? true,
          ),
          defaultSmsNotifications: Boolean(
            raw.defaultSmsNotifications ?? false,
          ),
        });
      })
      .catch(() => {
        if (isMounted) {
          setError("Unable to load enterprise settings. Confirm the backend API is running.");
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await updateEnterpriseSettings(form);
      invalidateEnterpriseLocale();
      toast.success("Enterprise settings saved to PostgreSQL.");
    } catch {
      toast.error("Failed to save enterprise settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="page-loading">Loading enterprise settings...</div>;
  }

  if (error) {
    return <div className="page-error">{error}</div>;
  }

  return (
    <form className="settings-page" onSubmit={(e) => void handleSave(e)}>
      <section className="settings-hero">
        <div>
          <span className="settings-eyebrow">ENTERPRISE CONFIGURATION</span>
          <h2>System Settings</h2>
          <p>
            Configure enterprise-wide data retention, security policies,
            localisation, and default notifications.
          </p>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon">
            <Database size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>Data Retention</h3>
            <p>Configure retention periods in days (30–3650).</p>
          </div>
        </div>

        <div className="zone-form-grid">
          <div className="form-field">
            <label htmlFor="dataRetentionDays">Meter Data Retention (Days)</label>
            <input
              id="dataRetentionDays"
              type="number"
              min={30}
              max={3650}
              value={form.dataRetentionDays}
              onChange={(e) =>
                setForm({ ...form, dataRetentionDays: Number(e.target.value) })
              }
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="auditLogRetentionDays">Audit Log Retention (Days)</label>
            <input
              id="auditLogRetentionDays"
              type="number"
              min={30}
              max={3650}
              value={form.auditLogRetentionDays}
              onChange={(e) =>
                setForm({ ...form, auditLogRetentionDays: Number(e.target.value) })
              }
              required
            />
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon">
            <ShieldCheck size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>Security Policies</h3>
            <p>Configure inactivity auto-logout timeout (5–1440 minutes).</p>
          </div>
        </div>

        <div className="zone-form-grid">
          <div className="form-field">
            <label htmlFor="autoLogoutMinutes">Auto Logout Minutes</label>
            <input
              id="autoLogoutMinutes"
              type="number"
              min={5}
              max={1440}
              value={form.autoLogoutMinutes}
              onChange={(e) =>
                setForm({ ...form, autoLogoutMinutes: Number(e.target.value) })
              }
              required
            />
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon">
            <Globe2 size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>Localisation</h3>
            <p>Regional timezone, language, currency and how dates are shown.</p>
          </div>
        </div>

        <div className="zone-form-grid">
          <div className="form-field">
            <label htmlFor="timeZone">Time Zone</label>
            <input
              id="timeZone"
              value={form.timeZone}
              onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="defaultLanguage">Default Language</label>
            <input
              id="defaultLanguage"
              value={form.defaultLanguage}
              onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="currency">Currency</label>
            <input
              id="currency"
              value={form.currency}
              onChange={(e) => setForm({ ...form, currency: e.target.value })}
              required
            />
          </div>
          <div className="form-field">
            <label htmlFor="dateFormat">Date Format</label>
            <select
              id="dateFormat"
              value={form.dateFormat}
              onChange={(e) => setForm({ ...form, dateFormat: e.target.value as DateFormat })}
            >
              {DATE_FORMATS.map((format) => (
                <option key={format} value={format}>
                  {format} (e.g. {formatDate(DATE_FORMAT_EXAMPLE, { ...DEFAULT_DISPLAY_LOCALE, dateFormat: format })})
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-section-icon">
            <Bell size={20} aria-hidden="true" />
          </span>
          <div>
            <h3>Default Notifications</h3>
            <p>System-wide default notification channels.</p>
          </div>
        </div>

        <div className="settings-list">
          <label className="setting-row" style={{ cursor: "pointer" }}>
            <div>
              <strong>Default Email Notifications</strong>
              <p>Enable email alerts by default for new accounts</p>
            </div>
            <input
              type="checkbox"
              checked={form.defaultEmailNotifications}
              onChange={(e) =>
                setForm({ ...form, defaultEmailNotifications: e.target.checked })
              }
            />
          </label>
          <label className="setting-row" style={{ cursor: "pointer" }}>
            <div>
              <strong>Default SMS Notifications</strong>
              <p>Enable SMS alerts by default for critical events</p>
            </div>
            <input
              type="checkbox"
              checked={form.defaultSmsNotifications}
              onChange={(e) =>
                setForm({ ...form, defaultSmsNotifications: e.target.checked })
              }
            />
          </label>
        </div>

        <div className="zone-form-actions" style={{ marginTop: 16 }}>
          <button type="submit" className="submit-zone-button" disabled={saving}>
            <Save size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {saving ? "Saving..." : "Save Enterprise Settings"}
          </button>
        </div>
      </section>
    </form>
  );
}

export default Settings;
