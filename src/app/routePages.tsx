import { lazy } from "react";

export const Dashboard = lazy(() => import("../features/end-user/pages/Dashboard"));
export const Bills = lazy(() => import("../features/end-user/pages/Bills"));
export const BillDetails = lazy(() => import("../features/end-user/pages/BillDetails"));
export const MeterData = lazy(() => import("../features/end-user/pages/MeterData"));
export const UserAlerts = lazy(() => import("../features/end-user/pages/UserAlerts"));
export const Profile = lazy(() => import("../features/end-user/pages/Profile"));
export const AccountProfilePage = lazy(() => import("../shared/pages/AccountProfilePage"));

async function loadEnterpriseStyles() {
  await import("../features/enterprise/styles/enterprise.css");
}

export const EnterpriseDashboard = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Dashboard");
});
export const Zones = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Zones");
});
export const Users = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Users");
});
export const ZoneDetails = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/ZoneDetails");
});
export const Meters = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Meters");
});
export const Reports = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Reports");
});
export const Alerts = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Alerts");
});
export const AuditLogs = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/AuditLogs");
});
export const Settings = lazy(async () => {
  await loadEnterpriseStyles();
  return import("../features/enterprise/pages/Settings");
});
