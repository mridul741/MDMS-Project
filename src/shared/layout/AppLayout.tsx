import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Globe,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Zap,
} from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { APP_NAVIGATION, type WorkspaceRole } from "./navigation";
import { useAppTheme } from "../theme/useAppTheme";
import { useAppLanguage, useTranslateDom, type AppLanguage } from "../i18n/translations";
import { useAuth } from "../../features/auth/context/useAuth";
import { APP_ROUTES } from "../routes/routePaths";
import {
  getNotificationsForUser,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  NOTIFICATIONS_UPDATED_EVENT,
  type AppNotification,
} from "../services/notificationService";
import { startPoller } from "../utils/poller";
import "./AppLayout.css";

/** How often the header bell checks for new notifications. */
const NOTIFICATION_POLL_INTERVAL_MS = 30_000;

export default function AppLayout({ role }: { role: WorkspaceRole }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [markingAll, setMarkingAll] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const { isDark, toggleTheme } = useAppTheme();
  const { language, setLanguage, t } = useAppLanguage();
  useTranslateDom(contentRef, language);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const configuration = APP_NAVIGATION[role];
  const userName = user?.name ?? configuration.userName;
  const initials = userName
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const currentPage = configuration.navigation.find(({ path }) =>
    location.pathname.startsWith(path),
  );

  // Poll the bell so alert notifications created by the backend appear without a reload
  // (paused while the tab is hidden; an in-page update event refreshes immediately).
  useEffect(() => {
    if (!user) return;
    const poller = startPoller<AppNotification[]>({
      intervalMs: NOTIFICATION_POLL_INTERVAL_MS,
      fetch: () => getNotificationsForUser(user),
      onSuccess: setNotifications,
      onError: (cause) => console.error("Unable to load header notifications.", cause),
    });
    const handleRefresh = () => poller.pollNow();
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleRefresh);
    return () => {
      poller.stop();
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleRefresh);
    };
  }, [user]);

  useEffect(() => {
    if (!bellOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setBellOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBellOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [bellOpen]);

  // Where a meter-alert notification leads: zone admins act on it, customers see their alerts.
  const alertPagePath =
    role === "zone"
      ? APP_ROUTES.zone.alerts
      : role === "end-user"
        ? APP_ROUTES.user.notifications
        : null;

  const unreadNotifications = notifications.filter((item) => !item.read);
  const unreadCount = unreadNotifications.length;
  const latestNotifications = notifications.slice(0, 8);

  const handleMarkOneRead = async (notificationId: string) => {
    try {
      await markNotificationAsRead(notificationId);
      setNotifications((current) =>
        current.map((item) =>
          item.id === notificationId ? { ...item, read: true } : item,
        ),
      );
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
    } catch (cause) {
      console.error("Unable to mark notification as read.", cause);
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsAsRead(unreadNotifications.map((item) => item.id));
      setNotifications((current) =>
        current.map((item) => ({ ...item, read: true })),
      );
      window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
    } catch (cause) {
      console.error("Unable to mark all notifications as read.", cause);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleLogout = () => {
    void logout("manual"); // server records the LOGOUT audit event
    navigate(APP_ROUTES.auth.login, { replace: true });
  };

  return (
    <div
      className={`mdms-shell${isDark ? " dark" : ""}${collapsed ? " mdms-sidebar-collapsed" : ""}`}
      data-role={role}
    >
      <aside className={`mdms-sidebar${mobileOpen ? " mdms-mobile-open" : ""}`}>
        <NavLink to={configuration.homePath} className="mdms-brand">
          <span className="mdms-brand-mark"><Zap size={21} fill="currentColor" /></span>
          <span>MDMS<small>{t("Meter data management")}</small></span>
        </NavLink>
        <div className="mdms-workspace">
          <span className="mdms-workspace-icon"><MapPin size={17} /></span>
          <span><strong>{role === "zone" && user?.zoneName ? user.zoneName : configuration.workspace}</strong><small>{t(configuration.roleLabel)}</small></span>
        </div>
        <span className="mdms-nav-caption">{t("WORKSPACE")}</span>
        <nav className="mdms-nav" aria-label={`${configuration.roleLabel} navigation`}>
          {configuration.navigation.map(({ label, path, icon: Icon, badge }) => (
            <NavLink
              key={path}
              to={path}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `mdms-nav-link${isActive ? " active" : ""}`}
            >
              <Icon size={18} />
              <span>{t(label)}</span>
              {badge && <b>{badge}</b>}
            </NavLink>
          ))}
        </nav>
        <div className="mdms-sidebar-footer">
          <div className="mdms-health">
            <ShieldCheck size={17} />
            <span><strong>{t("Systems operational")}</strong><small><i /> {t("Synced just now")}</small></span>
          </div>
          <button
            type="button"
            className="mdms-collapse"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((current) => !current)}
          >
            <Activity size={17} /><span>{collapsed ? t("Expand sidebar") : t("Collapse sidebar")}</span>
          </button>
        </div>
      </aside>
      {mobileOpen && (
        <button
          className="mdms-scrim"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <div className="mdms-main">
        <header className="mdms-header">
          <div className="mdms-breadcrumb">
            <button
              type="button"
              className="mdms-menu-button"
              aria-label="Toggle navigation"
              aria-expanded={mobileOpen}
              onClick={() => {
                if (window.innerWidth < 900) setMobileOpen((current) => !current);
                else setCollapsed((current) => !current);
              }}
            >
              <Menu size={19} />
            </button>
            <span>{t("Workspace")}</span><ChevronRight size={14} />
            <strong>{t(currentPage?.label ?? "Dashboard")}</strong>
          </div>
          <div className="mdms-header-tools">
            <button
              type="button"
              className="mdms-icon-button"
              aria-label={isDark ? "Use light theme" : "Use dark theme"}
              onClick={toggleTheme}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <label className="mdms-language">
              <Globe size={16} />
              <select
                aria-label="Language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as AppLanguage)}
              >
                <option value="en">EN</option>
                <option value="kn">ಕನ್ನಡ</option>
                <option value="hi">हिन्दी</option>
              </select>
            </label>
            <div className="mdms-notification-menu" ref={bellRef}>
              <button
                type="button"
                className="mdms-icon-button mdms-notification"
                aria-label="View notifications"
                aria-expanded={bellOpen}
                onClick={() => setBellOpen((current) => !current)}
              >
                <Bell size={18} />
                {unreadCount > 0 && (
                  <span className="mdms-notification-count">{unreadCount}</span>
                )}
              </button>
              {bellOpen && (
                <div className="mdms-notification-dropdown" role="dialog" aria-label="Latest notifications">
                  <div className="mdms-notification-header">
                    <div>
                      <strong>{t("Notifications")}</strong>
                      <small>{unreadCount} {t("unread")}</small>
                    </div>
                    <button
                      type="button"
                      className="mdms-notification-mark-all"
                      disabled={unreadCount === 0 || markingAll}
                      onClick={() => void handleMarkAllRead()}
                    >
                      <CheckCheck size={13} />
                      {markingAll ? t("Saving...") : t("Mark all as read")}
                    </button>
                  </div>
                  <div className="mdms-notification-list">
                    {latestNotifications.length === 0 ? (
                      <p className="mdms-notification-empty">{t("No notifications yet.")}</p>
                    ) : (
                      latestNotifications.map((item) => (
                        <div
                          key={item.id}
                          className={`mdms-notification-item${item.read ? " is-read" : " is-unread"}`}
                        >
                          <div className="mdms-notification-item-copy">
                            <strong>{item.title}</strong>
                            <p>{item.message}</p>
                            <small>{new Date(item.createdAt).toLocaleString("en-IN")}</small>
                            {item.type === "MeterAlert" && alertPagePath && (
                              <Link
                                className="mdms-notification-alert-link"
                                to={alertPagePath}
                                onClick={() => setBellOpen(false)}
                              >
                                {t("View alert")}
                              </Link>
                            )}
                          </div>
                          {!item.read && (
                            <button
                              type="button"
                              className="mdms-notification-mark-one"
                              title="Mark as read"
                              aria-label={`Mark ${item.title} as read`}
                              onClick={() => void handleMarkOneRead(item.id)}
                            >
                              <Check size={13} />
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mdms-notification-footer">
                    <Link
                      to={configuration.notificationsPath}
                      onClick={() => setBellOpen(false)}
                    >
                      {t("View all notifications")}
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <details className="mdms-profile-menu">
              <summary>
                <span className="mdms-avatar">{initials}</span>
                <span className="mdms-profile-copy">
                  <strong>{userName}</strong><small>{t(configuration.roleLabel)}</small>
                </span>
                <ChevronDown size={14} />
              </summary>
              <div className="mdms-profile-dropdown">
                <div><strong>{userName}</strong><small>{user?.email ?? configuration.email}</small></div>
                <NavLink to={configuration.settingsPath}><Settings size={15} /> {t("Settings")}</NavLink>
                <button type="button" onClick={handleLogout}>
                  <LogOut size={15} /> {t("Log out")}
                </button>
              </div>
            </details>
          </div>
        </header>
        <main className="mdms-content" ref={contentRef}>
          <Outlet context={{ role }} />
        </main>
        <footer className="mdms-footer">
          <span>© 2026 MDMS · {t("Meter data management")}</span>
          <span><i /> {t("System online")} <b>·</b> {role === "zone" && user?.zoneName ? user.zoneName : configuration.workspace}</span>
        </footer>
      </div>
    </div>
  );
}
