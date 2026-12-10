import "./Profile.css";
import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import API from "../../../services/http";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { useAuth } from "../../auth/context/useAuth";
import { storeUser } from "../../auth/services/authService";
import {
  getNotificationPreferences,
  saveNotificationPreferences,
} from "../../../shared/services/notificationPreferencesService";
import type { EndUserProfileRecord } from "../services/endUserPortalService";

type ProfileTab = "Personal Information" | "Security" | "Notifications";

function Profile() {
  const { user } = useAuth();
  const toast = useToast();
  const [activeTab, setActiveTab] =
    useState<ProfileTab>("Personal Information");

  const [profile, setProfile] = useState<EndUserProfileRecord | null>(null);
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const loadError = loadState?.userId === user?.id ? loadState?.error ?? "" : "";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [profileError, setProfileError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [inAppNotifications, setInAppNotifications] = useState(true);
  const [billReminders, setBillReminders] = useState(true);
  const [consumptionAlerts, setConsumptionAlerts] = useState(true);
  const [savingNotifications, setSavingNotifications] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;

    Promise.all([
      API.get<EndUserProfileRecord>("/settings/profile", {
        params: { userId: user.id },
      }),
      getNotificationPreferences(),
    ])
      .then(([response, preferences]) => {
        if (!active) return;
        const data = response.data;
        setProfile(data);
        setName(data.name ?? "");
        setEmail(data.email ?? "");
        setPhone(data.phone ?? "");
        setAddress(data.address ?? "");
        // Saved channel preferences (also used for automatic meter-alert notifications).
        setEmailNotifications(preferences.emailEnabled);
        setSmsNotifications(preferences.smsEnabled);
        setInAppNotifications(preferences.inAppEnabled);
        setConsumptionAlerts(preferences.alertNotificationsEnabled);
        setBillReminders(data.notificationPreferences?.billReminders ?? true);
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load profile.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load your profile. Confirm the backend API is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  if (loading) return <LoadingState label="Loading profile..." />;
  if (loadError || !profile || !user) {
    return <ErrorState description={loadError || "Profile unavailable."} />;
  }

  const handleProfileSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingProfile) return;
    setProfileError("");

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail) {
      setProfileError("Name and email are required.");
      return;
    }

    setSavingProfile(true);
    try {
      await API.put("/settings/profile", {
        name: trimmedName,
        phone: phone.trim(),
        address: address.trim(),
      });
      const updated: EndUserProfileRecord = {
        ...profile,
        name: trimmedName,
        phone: phone.trim(),
        address: address.trim(),
      };
      setProfile(updated);
      storeUser({
        ...user,
        name: trimmedName,
      });
      toast.success("Profile details saved.");
    } catch (cause) {
      console.error("Unable to save profile.", cause);
      toast.error("Failed to save profile details.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (savingPassword) return;
    setPasswordError("");

    if (!currentPassword) {
      setPasswordError("Current password is required.");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError("New password must contain at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }

    setSavingPassword(true);
    try {
      await API.post("/auth/change-password", {
        currentPassword,
        newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated successfully.");
    } catch (cause) {
      console.error("Unable to update password.", cause);
      if (axios.isAxiosError(cause)) {
        const msg = (cause.response?.data as { message?: string } | undefined)?.message;
        if (msg) setPasswordError(msg);
      }
      toast.error("Failed to update password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleNotificationSave = async () => {
    if (savingNotifications) return;
    setSavingNotifications(true);
    try {
      const saved = await saveNotificationPreferences({
        emailEnabled: emailNotifications,
        smsEnabled: smsNotifications,
        inAppEnabled: inAppNotifications,
        alertNotificationsEnabled: consumptionAlerts,
      });
      setProfile({
        ...profile,
        notificationPreferences: {
          email: saved.emailEnabled,
          sms: saved.smsEnabled,
          billReminders,
          consumptionAlerts: saved.alertNotificationsEnabled,
        },
      });
      toast.success("Notification preferences saved.");
    } catch (cause) {
      console.error("Unable to save notification preferences.", cause);
      toast.error("Failed to save notification preferences.");
    } finally {
      setSavingNotifications(false);
    }
  };

  const initials = (name || user.name)
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="profile-page">
      <div className="profile-header">
        <h1>My Profile</h1>
        <p>Manage your personal information and account settings.</p>
      </div>

      <div className="profile-layout">
        <aside className="profile-sidebar">
          <div className="profile-avatar">{initials}</div>
          <h2>{name || user.name}</h2>
          <p>{user.role === "end-user" ? "Consumer" : user.role}</p>

          <nav className="profile-tabs">
            {(
              [
                "Personal Information",
                "Security",
                "Notifications",
              ] as ProfileTab[]
            ).map((tab) => (
              <button
                type="button"
                key={tab}
                className={activeTab === tab ? "active" : ""}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            ))}
          </nav>
        </aside>

        <main className="profile-content">
          {activeTab === "Personal Information" && (
            <section>
              <h2>Personal Information</h2>
              <p className="profile-description">
                Update your personal and contact details.
              </p>

              <form onSubmit={handleProfileSave}>
                <div className="profile-form-grid">
                  <div className="profile-field">
                    <label htmlFor="profile-name">Full Name</label>
                    <input
                      id="profile-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="profile-field">
                    <label htmlFor="profile-email">Email Address</label>
                    <input
                      id="profile-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>

                  <div className="profile-field">
                    <label htmlFor="profile-phone">Phone Number</label>
                    <input
                      id="profile-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      required
                    />
                  </div>

                  <div className="profile-field">
                    <label htmlFor="profile-address">Address</label>
                    <input
                      id="profile-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {profileError && (
                  <p className="mdms-auth-error" role="alert" style={{ marginBottom: "12px" }}>
                    {profileError}
                  </p>
                )}

                <button
                  type="submit"
                  className="profile-save-button"
                  disabled={savingProfile}
                >
                  {savingProfile ? "Saving..." : "Save Changes"}
                </button>
              </form>
            </section>
          )}

          {activeTab === "Security" && (
            <section>
              <h2>Security Settings</h2>
              <p className="profile-description">
                Change your account password.
              </p>

              <form onSubmit={handlePasswordChange}>
                <div className="profile-password-fields">
                  <div className="profile-field">
                    <label htmlFor="current-password">Current Password</label>
                    <input
                      id="current-password"
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                    />
                  </div>

                  <div className="profile-field">
                    <label htmlFor="new-password">New Password</label>
                    <input
                      id="new-password"
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={8}
                      required
                    />
                  </div>

                  <div className="profile-field">
                    <label htmlFor="confirm-password">
                      Confirm New Password
                    </label>
                    <input
                      id="confirm-password"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={8}
                      required
                    />
                  </div>
                </div>

                {passwordError && (
                  <p className="mdms-auth-error" role="alert" style={{ marginBottom: "12px" }}>
                    {passwordError}
                  </p>
                )}

                <button
                  type="submit"
                  className="profile-save-button"
                  disabled={savingPassword}
                >
                  {savingPassword ? "Updating..." : "Update Password"}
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

              <div className="notification-setting">
                <div>
                  <strong>Email Notifications</strong>
                  <p>Receive updates through email.</p>
                </div>
                <input
                  type="checkbox"
                  checked={emailNotifications}
                  onChange={(e) => setEmailNotifications(e.target.checked)}
                  aria-label="Email notifications"
                />
              </div>

              <div className="notification-setting">
                <div>
                  <strong>SMS Notifications</strong>
                  <p>Receive updates through text messages.</p>
                </div>
                <input
                  type="checkbox"
                  checked={smsNotifications}
                  onChange={(e) => setSmsNotifications(e.target.checked)}
                  aria-label="SMS notifications"
                />
              </div>

              <div className="notification-setting">
                <div>
                  <strong>In-app Notifications</strong>
                  <p>Show notifications in the bell and on the Notifications page.</p>
                </div>
                <input
                  type="checkbox"
                  checked={inAppNotifications}
                  onChange={(e) => setInAppNotifications(e.target.checked)}
                  aria-label="In-app notifications"
                />
              </div>

              <div className="notification-setting">
                <div>
                  <strong>Bill Payment Reminders</strong>
                  <p>Get reminders about upcoming bill payments.</p>
                </div>
                <input
                  type="checkbox"
                  checked={billReminders}
                  onChange={(e) => setBillReminders(e.target.checked)}
                  aria-label="Bill payment reminders"
                />
              </div>

              <div className="notification-setting">
                <div>
                  <strong>Meter &amp; Consumption Alerts</strong>
                  <p>
                    Get notified when an alert is raised on your meter (unusual usage, no
                    readings). Uses the channels above.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={consumptionAlerts}
                  onChange={(e) => setConsumptionAlerts(e.target.checked)}
                  aria-label="Consumption alerts"
                />
              </div>

              <button
                type="button"
                className="profile-save-button"
                disabled={savingNotifications}
                onClick={() => void handleNotificationSave()}
              >
                {savingNotifications ? "Saving..." : "Save Preferences"}
              </button>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

export default Profile;
