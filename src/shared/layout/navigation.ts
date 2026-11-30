import {
  Bell,
  ChartNoAxesCombined,
  ClipboardList,
  Gauge,
  LayoutDashboard,
  MapPin,
  Settings,
  UserRound,
  Users,
  WalletCards,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { APP_ROUTES, type WorkspaceRole } from "../routes/routePaths";
export type { WorkspaceRole } from "../routes/routePaths";

interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  badge?: string;
}

interface LayoutConfiguration {
  roleLabel: string;
  workspace: string;
  initials: string;
  userName: string;
  email: string;
  homePath: string;
  profilePath: string;
  settingsPath: string;
  notificationsPath: string;
  navigation: NavigationItem[];
}

export const APP_NAVIGATION: Record<WorkspaceRole, LayoutConfiguration> = {
  "end-user": {
    roleLabel: "Consumer",
    workspace: "My account",
    initials: "AR",
    userName: "Ananya Rao",
    email: "ananya.rao@mdms.in",
    homePath: APP_ROUTES.user.dashboard,
    profilePath: APP_ROUTES.user.profile,
    settingsPath: APP_ROUTES.user.profile,
    notificationsPath: APP_ROUTES.user.notifications,
    navigation: [
      { label: "Dashboard", path: APP_ROUTES.user.dashboard, icon: LayoutDashboard },
      { label: "Bills & payments", path: APP_ROUTES.user.bills, icon: WalletCards },
      { label: "Meter readings", path: APP_ROUTES.user.readings, icon: Gauge },
      { label: "Notifications", path: APP_ROUTES.user.notifications, icon: Bell },
      { label: "Profile", path: APP_ROUTES.user.profile, icon: UserRound },
    ],
  },
  zone: {
    roleLabel: "Zone administrator",
    workspace: "Mangalore Zone",
    initials: "RS",
    userName: "Rahul Sharma",
    email: "rahul.sharma@mdms.in",
    homePath: APP_ROUTES.zone.dashboard,
    profilePath: APP_ROUTES.zone.profile,
    settingsPath: APP_ROUTES.zone.settings,
    notificationsPath: APP_ROUTES.zone.alerts,
    navigation: [
      { label: "Dashboard", path: APP_ROUTES.zone.dashboard, icon: LayoutDashboard },
      { label: "Meter Management", path: APP_ROUTES.zone.meters, icon: Gauge },
      { label: "User Management", path: APP_ROUTES.zone.users, icon: UserRound },
      { label: "Reports & Analytics", path: APP_ROUTES.zone.reports, icon: ChartNoAxesCombined },
      { label: "Alerts", path: APP_ROUTES.zone.alerts, icon: Bell, badge: "18" },
      { label: "Profile", path: APP_ROUTES.zone.profile, icon: UserRound },
      { label: "Settings", path: APP_ROUTES.zone.settings, icon: Settings },
    ],
  },
  enterprise: {
    roleLabel: "Enterprise administrator",
    workspace: "All zones",
    initials: "EA",
    userName: "Enterprise Admin",
    email: "admin@mdms.in",
    homePath: APP_ROUTES.enterprise.dashboard,
    profilePath: APP_ROUTES.enterprise.profile,
    settingsPath: APP_ROUTES.enterprise.settings,
    notificationsPath: APP_ROUTES.enterprise.alerts,
    navigation: [
      { label: "Dashboard", path: APP_ROUTES.enterprise.dashboard, icon: LayoutDashboard },
      { label: "Zones", path: APP_ROUTES.enterprise.zones, icon: MapPin },
      { label: "Meters", path: APP_ROUTES.enterprise.meters, icon: Gauge },
      { label: "Users & roles", path: APP_ROUTES.enterprise.users, icon: Users },
      { label: "Reports", path: APP_ROUTES.enterprise.reports, icon: ChartNoAxesCombined },
      { label: "Alerts", path: APP_ROUTES.enterprise.alerts, icon: Bell },
      { label: "Audit logs", path: APP_ROUTES.enterprise.auditLogs, icon: ClipboardList },
      { label: "Profile", path: APP_ROUTES.enterprise.profile, icon: UserRound },
      { label: "Settings", path: APP_ROUTES.enterprise.settings, icon: Settings },
    ],
  },
};
