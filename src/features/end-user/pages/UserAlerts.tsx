import "./UserAlerts.css";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../../../shared/components/SharedComponents";
import { useAuth } from "../../auth/context/useAuth";
import {
  getEndUserNotifications,
  setEndUserNotificationRead,
} from "../services/endUserService";
import type { EndUserNotification } from "../types/endUser";

type NotificationFilter = "All" | "Read" | "Unread";

const formatDate = (date: string) =>
  new Date(date).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

function UserAlerts() {
  const { user } = useAuth();
  const customerId = user?.role === "end-user" ? user.customerId : undefined;
  const [notifications, setNotifications] = useState<EndUserNotification[]>([]);
  const [filter, setFilter] = useState<NotificationFilter>("All");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([customerId, retry]);
  const [loadState, setLoadState] = useState<{ key: string; error?: string } | null>(null);
  const loading = loadState?.key !== requestKey;
  const error = loadState?.key === requestKey ? loadState.error ?? "" : "";

  useEffect(() => {
    let active = true;
    if (!customerId) return () => { active = false; };

    getEndUserNotifications(customerId)
      .then(({ data }) => {
        if (!active) return;
        setNotifications(data);
        setLoadState({ key: requestKey });
      })
      .catch((cause: unknown) => {
        console.error("Unable to load customer notifications.", cause);
        if (active) {
          setLoadState({
            key: requestKey,
            error: "Unable to load your notifications. Check whether JSON Server is running.",
          });
        }
      });

    return () => { active = false; };
  }, [customerId, retry, requestKey]);

  const updateReadState = async (target: EndUserNotification | null) => {
    if (!customerId) return;
    setSaving(true);
    setActionError("");
    try {
      const unread = target
        ? [target]
        : notifications.filter((notification) => !notification.read);
      await Promise.all(unread.map((notification) =>
        setEndUserNotificationRead(customerId, notification.id, true),
      ));
      const refreshed = await getEndUserNotifications(customerId);
      setNotifications(refreshed.data);
    } catch (cause: unknown) {
      console.error("Unable to update notification read status.", cause);
      setActionError("Unable to save notification status. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const filteredNotifications = notifications.filter((notification) => {
    if (filter === "Read") return notification.read;
    if (filter === "Unread") return !notification.read;
    return true;
  });
  const unreadCount = notifications.filter((notification) => !notification.read).length;

  if (!customerId) {
    return (
      <div className="user-alerts-page">
        <ErrorState
          title="Notifications unavailable"
          description="The signed-in demo account is not linked to a customer record."
        />
      </div>
    );
  }
  if (loading) return <LoadingState label="Loading your notifications..." />;
  if (error) {
    return (
      <div className="user-alerts-page">
        <ErrorState
          title="Notifications unavailable"
          description={error}
          onRetry={() => setRetry((current) => current + 1)}
        />
      </div>
    );
  }

  return (
    <div className="user-alerts-page">
      <div className="user-alerts-header">
        <div>
          <h1>Notifications</h1>
          <p>Stay updated about your electricity service.</p>
        </div>
        <span className="unread-count">{unreadCount} Unread</span>
      </div>

      {actionError && <p className="user-alerts-error" role="alert">{actionError}</p>}
      <div className="alerts-toolbar">
        <select
          value={filter}
          onChange={(event) => setFilter(event.target.value as NotificationFilter)}
          aria-label="Filter notifications"
        >
          <option value="All">All Notifications</option>
          <option value="Unread">Unread</option>
          <option value="Read">Read</option>
        </select>
        <button
          type="button"
          disabled={saving || unreadCount === 0}
          onClick={() => updateReadState(null)}
        >
          {saving ? "Saving..." : "Mark All as Read"}
        </button>
      </div>

      <div className="alerts-list" aria-busy={saving}>
        {filteredNotifications.map((notification) => (
          <article
            key={notification.id}
            className={`alert-card ${notification.read ? "read" : "unread"}`}
          >
            <div className="alert-card-content">
              <div className="alert-card-heading">
                <h2>{notification.title}</h2>
                <span className={`alert-type ${notification.type.toLowerCase().replace(/\s+/g, "-")}`}>
                  {notification.type}
                </span>
              </div>
              <p>{notification.message}</p>
              <div className="alert-card-footer">
                <span>{formatDate(notification.createdAt)}</span>
                {notification.read ? (
                  <span className="read-label">Read</span>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => updateReadState(notification)}
                  >
                    Mark as Read
                  </button>
                )}
              </div>
            </div>
          </article>
        ))}
        {filteredNotifications.length === 0 && (
          <EmptyState
            title="No notifications found"
            description="There are no notifications in this category."
          />
        )}
      </div>
    </div>
  );
}

export default UserAlerts;
