
import { Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

// End-user pages
import Dashboard from "../features/end-user/pages/Dashboard";
import Bills from "../features/end-user/pages/Bills";
import BillDetails from "../features/end-user/pages/BillDetails";
import MeterData from "../features/end-user/pages/MeterData";
import UserAlerts from "../features/end-user/pages/UserAlerts";
import Profile from "../features/end-user/pages/Profile";

// Shared layout
import AppLayout from "../shared/layout/AppLayout";
import RouteErrorBoundary from "../shared/routes/RouteErrorBoundary";
import { LoadingState } from "../shared/components/SharedComponents";

// Zone pages
import {
  MeterDetails,
  MeterManagement,
  Reports as ZoneReports,
  Alerts as ZoneAlerts,
  UserManagement,
  ZoneDashboard,
  ZoneSettings,
} from "../features/zone/components/ZoneRoutePages";

// Enterprise pages
import EnterpriseDashboard from "../features/enterprise/pages/Dashboard";
import Zones from "../features/enterprise/pages/Zones";
import Users from "../features/enterprise/pages/Users";
import ZoneDetails from "../features/enterprise/pages/ZoneDetails";
import Meters from "../features/enterprise/pages/Meters";
import Reports from "../features/enterprise/pages/Reports";
import Alerts from "../features/enterprise/pages/Alerts";
import AuditLogs from "../features/enterprise/pages/AuditLogs";
import Settings from "../features/enterprise/pages/Settings";
import { APP_ROUTES, ROLE_DESTINATIONS } from "../shared/routes/routePaths";
import { AccessDeniedPage, MaintenancePage, NotFoundPage } from "../shared/routes/UtilityPages";
import "../features/enterprise/styles/enterprise.css";

const loadingPage = <LoadingState label="Loading page..." />;

function lazyElement(element: ReactNode) {
  return <Suspense fallback={loadingPage}>{element}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: APP_ROUTES.home,
    element: <Navigate to={ROLE_DESTINATIONS["end-user"]} replace />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.utility.maintenance,
    element: <MaintenancePage />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.utility.accessDenied,
    element: <AccessDeniedPage />,
    errorElement: <RouteErrorBoundary />,
  },

  // End-user routes
  {
    path: APP_ROUTES.home,
    element: <AppLayout role="end-user" />,
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: APP_ROUTES.user.dashboard, element: <Dashboard /> },
      { path: APP_ROUTES.user.bills, element: <Bills /> },
      { path: APP_ROUTES.user.billDetailsPattern, element: <BillDetails /> },
      { path: APP_ROUTES.user.readings, element: <MeterData /> },
      { path: APP_ROUTES.user.legacyMeterData, element: <Navigate to={APP_ROUTES.user.readings} replace /> },
      { path: APP_ROUTES.user.notifications, element: <UserAlerts /> },
      { path: APP_ROUTES.user.legacyAlerts, element: <Navigate to={APP_ROUTES.user.notifications} replace /> },
      { path: APP_ROUTES.user.profile, element: <Profile /> },
      { path: APP_ROUTES.user.legacyProfile, element: <Navigate to={APP_ROUTES.user.profile} replace /> },
    ],
  },

  // Zone Admin routes
  {
    path: APP_ROUTES.zone.root,
    element: <AppLayout role="zone" />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        index: true,
        element: <Navigate to={ROLE_DESTINATIONS.zone} replace />,
      },
      {
        path: APP_ROUTES.zone.dashboard,
        element: lazyElement(<ZoneDashboard />),
      },
      {
        path: APP_ROUTES.zone.meters,
        element: lazyElement(<MeterManagement />),
      },
      {
        path: APP_ROUTES.zone.meterDetailsPattern,
        element: lazyElement(<MeterDetails />),
      },
      {
        path: APP_ROUTES.zone.users,
        element: lazyElement(<UserManagement />),
      },
      {
        path: APP_ROUTES.zone.reports,
        element: lazyElement(<ZoneReports />),
      },
      {
        path: APP_ROUTES.zone.alerts,
        element: lazyElement(<ZoneAlerts />),
      },
      {
        path: APP_ROUTES.zone.settings,
        element: lazyElement(<ZoneSettings />),
      },
    ],
  },

  // Enterprise routes
  {
    path: APP_ROUTES.enterprise.root,
    element: <AppLayout role="enterprise" />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        index: true,
        element: <Navigate to={ROLE_DESTINATIONS.enterprise} replace />,
      },
      {
        path: APP_ROUTES.enterprise.dashboard,
        element: <EnterpriseDashboard />,
      },
      {
        path: APP_ROUTES.enterprise.zones,
        element: <Zones />,
      },
      {
        path: APP_ROUTES.enterprise.zoneDetailsPattern,
        element: <ZoneDetails />,
      },
      {
        path: APP_ROUTES.enterprise.users,
        element: <Users />,
      },
      {
        path: APP_ROUTES.enterprise.meters,
        element: <Meters />,
      },
      {
        path: APP_ROUTES.enterprise.reports,
        element: <Reports />,
      },
      {
        path: APP_ROUTES.enterprise.alerts,
        element: <Alerts />,
      },
      {
        path: APP_ROUTES.enterprise.auditLogs,
        element: <AuditLogs />,
      },
      {
        path: APP_ROUTES.enterprise.settings,
        element: <Settings />,
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
    errorElement: <RouteErrorBoundary />,
  },
]);
