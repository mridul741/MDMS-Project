import "./UserAlerts.css";
import { useEffect, useState } from "react";
import { ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useToast } from "../../../shared/components/useToast";
import { notifyNotificationsUpdated } from "../../../shared/services/notificationService";
import { useAuth } from "../../auth/context/useAuth";
import { MeterAlertsPanel } from "../components/MeterAlertsPanel";
import {
  getUserNotifications,
  markNotificationRead,
  type UserNotificationRecord,
} from "../services/endUserPortalService";

function UserAlerts() {
  const { user } = useAuth();
  const toast = useToast();
  const [alerts, setAlerts] = useState<UserNotificationRecord[]>([]);
  const [filter, setFilter] = useState("All");
  const [loadState, setLoadState] = useState<{ userId: string; error?: string } | null>(null);
  const loading = Boolean(user) && loadState?.userId !== user?.id;
  const error = loadState?.userId === user?.id ? loadState?.error ?? "" : "";
  const [savingAll, setSavingAll] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;

    getUserNotifications(user.id)
      .then((response) => {
        if (!active) return;
        setAlerts(response.data);
        setLoadState({ userId: user.id });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load notifications.", cause);
        if (active) {
          setLoadState({
            userId: user.id,
            error: "Unable to load notifications. Confirm the backend API is running.",
          });
        }
      });

    return () => {
      active = false;
    };
  }, [user]);

  const filteredAlerts = alerts.filter((alert) => {
    if (filter === "Read") return alert.read;
    if (filter === "Unread") return !alert.read;
    return true;
  });

  const markAsRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setAlerts((previous) =>
        previous.map((alert) =>
          alert.id === id ? { ...alert, read: true } : alert,
        ),
      );
      notifyNotificationsUpdated();
      toast.success("Notification marked as read.");
    } catch (cause) {
      console.error("Unable to mark notification as read.", cause);
      toast.error("Failed to update notification.");
    }
  };

  const markAllAsRead = async () => {
    const unread = alerts.filter((alert) => !alert.read);
    if (unread.length === 0 || savingAll) return;

    setSavingAll(true);
    try {
      await Promise.all(unread.map((item) => markNotificationRead(item.id)));
      setAlerts((previous) => previous.map((alert) => ({ ...alert, read: true })));
      notifyNotificationsUpdated();
      toast.success("All notifications marked as read.");
    } catch (cause) {
      console.error("Unable to mark all notifications as read.", cause);
      toast.error("Failed to mark all notifications as read.");
    } finally {
      setSavingAll(false);
    }
  };

  const unreadCount = alerts.filter((alert) => !alert.read).length;

  if (loading) return <LoadingState label="Loading notifications..." />;
  if (error) return <ErrorState description={error} />;

  return (
    <div className="user-alerts-page">
      <div className="user-alerts-header">
        <div>
          <h1>Notifications</h1>
          <p>Stay updated about your electricity service.</p>
        </div>

        <span className="unread-count">{unreadCount} Unread</span>
      </div>

      {user && <MeterAlertsPanel userId={user.id} />}

      <div className="alerts-toolbar">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          aria-label="Filter notifications"
        >
          <option value="All">All Notifications</option>
          <option value="Unread">Unread</option>
          <option value="Read">Read</option>
        </select>

        <button
          type="button"
          disabled={unreadCount === 0 || savingAll}
          onClick={() => void markAllAsRead()}
        >
          {savingAll ? "Saving..." : "Mark All as Read"}
        </button>
      </div>

      <div className="alerts-list">
        {filteredAlerts.length > 0 ? (
          filteredAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`alert-card ${alert.read ? "read" : "unread"}`}
            >
              <div className="alert-card-content">
                <div className="alert-card-heading">
                  <h2>{alert.title}</h2>
                  <span
                    className={`alert-type ${alert.type.toLowerCase().replace(/\s+/g, "-")}`}
                  >
                    {alert.type}
                  </span>
                </div>

                <p>{alert.message}</p>

                <div className="alert-card-footer">
                  <span>{new Date(alert.createdAt).toLocaleString("en-IN")}</span>
                  {alert.read ? (
                    <span className="read-label">Read</span>
                  ) : (
                    <button type="button" onClick={() => void markAsRead(alert.id)}>
                      Mark as Read
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="alerts-empty">
            <h2>No notifications found</h2>
            <p>There are no notifications in this category.</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default UserAlerts;
