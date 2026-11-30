import { lazy } from "react";

async function loadZoneStyles() {
  await import("../zone.css");
}

export const ZoneDashboard = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/Dashboard");
});
export const MeterManagement = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/MeterManagement");
});
export const MeterDetails = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/MeterDetails");
});
export const UserManagement = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/UserManagement");
});
export const Reports = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/Reports");
});
export const Alerts = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/Alerts");
});
export const ZoneSettings = lazy(async () => {
  await loadZoneStyles();
  return import("../pages/ZoneSettings");
});
