
export type WorkspaceRole = "end-user" | "zone" | "enterprise";

export const APP_ROUTES = {
  home: "/",
  auth: {
    login: "/login",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    resetPasswordPattern: "/reset-password/:token",
    resetPasswordForToken: (token: string) =>
      `/reset-password/${encodeURIComponent(token)}`,
    devMailbox: "/dev/mailbox",
  },
  utility: {
    maintenance: "/maintenance",
    accessDenied: "/access-denied",
  },
  user: {
    dashboard: "/user/dashboard",
    bills: "/user/bills",
    payments: "/user/payments",
    billDetailsPattern: "/user/bills/:billId",
    billDetails: (billId: string) =>
      `/user/bills/${encodeURIComponent(billId)}`,
    readings: "/user/readings",
    legacyMeterData: "/user/meter-data",
    notifications: "/user/notifications",
    legacyAlerts: "/user/alerts",
    profile: "/user/profile",
    legacyProfile: "/profile",
  },
  zone: {
    root: "/zone",
    dashboard: "/zone/dashboard",
    meters: "/zone/meters",
    meterDetailsPattern: "/zone/meters/:meterId",
    meterDetails: (meterId: string) =>
      `/zone/meters/${encodeURIComponent(meterId)}`,
    users: "/zone/users",
    reports: "/zone/reports",
    alerts: "/zone/alerts",
    settings: "/zone/settings",
  },
  enterprise: {
    root: "/enterprise",
    dashboard: "/enterprise/dashboard",
    zones: "/enterprise/zones",
    zoneDetailsPattern: "/enterprise/zones/:zoneId",
    zoneDetails: (zoneId: string) =>
      `/enterprise/zones/${encodeURIComponent(zoneId)}`,
    users: "/enterprise/users",
    meters: "/enterprise/meters",
    reports: "/enterprise/reports",
    alerts: "/enterprise/alerts",
    auditLogs: "/enterprise/audit-logs",
    settings: "/enterprise/settings",
  },
} as const;

export const ROLE_DESTINATIONS: Record<WorkspaceRole, string> = {
  "end-user": APP_ROUTES.user.dashboard,
  zone: APP_ROUTES.zone.dashboard,
  enterprise: APP_ROUTES.enterprise.dashboard,
};
