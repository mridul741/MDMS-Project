import "./Profile.css";
import { useEffect, useState, type FormEvent } from "react";
import { AccountIdentity, ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import { changeDemoPassword } from "../../auth/services/authService";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  getEndUser,
  updateEndUser,
} from "../services/endUserService";
import type { EndUserRecord, NotificationPreferences } from "../types/endUser";

type ProfileTab = "Personal Information" | "Security" | "Notifications";
type Message = { type: "success" | "error"; text: string } | null;

function Profile() {
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [activeTab, setActiveTab] = useState<ProfileTab>("Personal Information");
  const [profile, setProfile] = useState<EndUserRecord | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([customerId, retry]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== requestKey;
  const loadError = loadState?.key === requestKey ? loadState.error ?? "" : "";
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const [preferences, setPreferences] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    let active = true;
    if (!customerId) return () => { active = false; };

    getEndUser(customerId)
      .then(({ data }) => {
        if (!active) return;
        setProfile(data);
        setPreferences({
          ...DEFAULT_NOTIFICATION_PREFERENCES,
          ...data.notificationPreferences,
        });
        setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customer profile.", cause);
        if (active) {
          setLoadState({
            key: requestKey,
            error: "Unable to load your profile. Check whether JSON Server is running.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId, retry, requestKey]);

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!customerId || !profile) return;
    setSavingProfile(true);
    setMessage(null);
    try {
      const { data } = await updateEndUser(customerId, {
        name: profile.name.trim(),
        email: profile.email.trim(),
        phone: profile.phone?.trim() ?? "",
        address: profile.address?.trim() ?? "",
      });
      setProfile(data);
      setMessage({ type: "success", text: "Profile information saved." });
    } catch (cause: unknown) {
      console.error("Unable to save customer profile.", cause);
      setMessage({ type: "error", text: "Unable to save profile changes. Please try again." });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage({ type: "error", text: "New password and confirmation do not match." });
      return;
    }
    if (newPassword.length < 8) {
      setMessage({ type: "error", text: "New password must contain at least 8 characters." });
      return;
    }
    if (!user || !changeDemoPassword(user.email, currentPassword, newPassword)) {
      setMessage({ type: "error", text: "Current password is incorrect." });
      return;
    }

    setMessage({ type: "success", text: "Demo account password updated." });
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const handleNotificationSave = async () => {
    if (!customerId) return;
    setSavingPreferences(true);
    setMessage(null);
    try {
      const { data } = await updateEndUser(customerId, {
        notificationPreferences: preferences,
      });
      setProfile(data);
      setMessage({ type: "success", text: "Notification preferences saved." });
    } catch (cause: unknown) {
      console.error("Unable to save notification preferences.", cause);
      setMessage({ type: "error", text: "Unable to save notification preferences. Please try again." });
    } finally {
      setSavingPreferences(false);
    }
  };

  const updatePreference = (key: keyof NotificationPreferences, value: boolean) => {
    setPreferences((current) => ({ ...current, [key]: value }));
    setMessage(null);
  };

  if (!customerId) {
    return (
      <div className="profile-page">
        <ErrorState
          title="Profile unavailable"
          description="The signed-in demo account is not linked to a customer record."
        />
      </div>
    );
  }
  if (loading) return <LoadingState label="Loading your profile..." />;
  if (loadError || !profile) {
    return (
      <div className="profile-page">
        <ErrorState
          title="Profile unavailable"
          description={loadError || "No customer profile is available."}
          onRetry={() => setRetry((current) => current + 1)}
        />
      </div>
    );
  }

  return (
    <div className="profile-page">
      <div className="profile-header">
        <h1>My Profile</h1>
        <p>Manage your personal information and account settings.</p>
      </div>

      <div className="profile-layout">
        <aside className="profile-sidebar">
          <AccountIdentity
            name={profile.name}
            role="End User"
            detail={profile.id}
            className="profile-identity"
            avatarClassName="profile-avatar"
          />
          <nav className="profile-tabs" aria-label="Profile sections">
            {(["Personal Information", "Security", "Notifications"] as const).map((tab) => (
              <button
                type="button"
                key={tab}
                className={activeTab === tab ? "active" : ""}
                aria-current={activeTab === tab ? "page" : undefined}
                onClick={() => {
                  setActiveTab(tab);
                  setMessage(null);
                }}
              >
                {tab}
              </button>
            ))}
          </nav>
        </aside>

        <main className="profile-content">
          {message && (
            <p className={`profile-message ${message.type}`} role={message.type === "error" ? "alert" : "status"}>
              {message.text}
            </p>
          )}

          {activeTab === "Personal Information" && (
            <section>
              <h2>Personal Information</h2>
              <p className="profile-description">Update your personal and contact details.</p>
              <form onSubmit={handleProfileSave}>
                <div className="profile-form-grid">
                  <div className="profile-field">
                    <label htmlFor="profile-name">Full Name</label>
                    <input
                      id="profile-name"
                      value={profile.name}
                      onChange={(event) => setProfile({ ...profile, name: event.target.value })}
                      required
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="profile-email">Email Address</label>
                    <input
                      id="profile-email"
                      type="email"
                      value={profile.email}
                      onChange={(event) => setProfile({ ...profile, email: event.target.value })}
                      required
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="profile-phone">Phone Number</label>
                    <input
                      id="profile-phone"
                      type="tel"
                      value={profile.phone ?? ""}
                      onChange={(event) => setProfile({ ...profile, phone: event.target.value })}
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="profile-address">Address</label>
                    <input
                      id="profile-address"
                      value={profile.address ?? ""}
                      onChange={(event) => setProfile({ ...profile, address: event.target.value })}
                    />
                  </div>
                </div>
                <button type="submit" className="profile-save-button" disabled={savingProfile}>
                  {savingProfile ? "Saving..." : "Save Changes"}
                </button>
              </form>
            </section>
          )}

          {activeTab === "Security" && (
            <section>
              <h2>Security Settings</h2>
              <p className="profile-description">Change your demo account password.</p>
              <form onSubmit={handlePasswordChange}>
                <div className="profile-password-fields">
                  <div className="profile-field">
                    <label htmlFor="current-password">Current Password</label>
                    <input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      required
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="new-password">New Password</label>
                    <input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      minLength={8}
                      required
                    />
                  </div>
                  <div className="profile-field">
                    <label htmlFor="confirm-password">Confirm New Password</label>
                    <input
                      id="confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      minLength={8}
                      required
                    />
                  </div>
                </div>
                <button type="submit" className="profile-save-button">
                  Update Password
                </button>
              </form>
            </section>
          )}

          {activeTab === "Notifications" && (
            <section>
              <h2>Notification Preferences</h2>
              <p className="profile-description">
                Choose which notifications you want to receive.
              </p>
              {([
                ["email", "Email Notifications", "Receive updates through email."],
                ["sms", "SMS Notifications", "Receive updates through text messages."],
                ["billReminders", "Bill Payment Reminders", "Get reminders about upcoming bill payments."],
                ["consumptionAlerts", "Consumption Alerts", "Get notified about unusual electricity usage."],
              ] as const).map(([key, title, description]) => (
                <div className="notification-setting" key={key}>
                  <div>
                    <strong>{title}</strong>
                    <p>{description}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences[key]}
                    onChange={(event) => updatePreference(key, event.target.checked)}
                    aria-label={title}
                  />
                </div>
              ))}
              <button
                type="button"
                className="profile-save-button"
                disabled={savingPreferences}
                onClick={handleNotificationSave}
              >
                {savingPreferences ? "Saving..." : "Save Preferences"}
              </button>
            </section>
          )}
        </main>
      </div>
      <p className="profile-demo-note">
        Profile and notification preference changes are stored in the Phase 1 demo data.
      </p>
    </div>
  );
}

export default Profile;
