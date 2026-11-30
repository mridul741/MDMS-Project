
import { Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

// Authentication
import Login from "../features/auth/pages/Login";
import ForgotPassword from "../features/auth/pages/ForgotPassword";
import ResetPassword from "../features/auth/pages/ResetPassword";
import RequireRole from "../features/auth/components/RequireRole";
import HomeRedirect from "../features/auth/components/HomeRedirect";
import ProfileRedirect from "../features/auth/components/ProfileRedirect";

import {
  AccountProfilePage,
  Alerts,
  AuditLogs,
  BillDetails,
  Bills,
  Dashboard,
  EnterpriseDashboard,
  Meters,
  MeterData,
  Profile,
  Reports,
  Settings,
  UserAlerts,
  Users,
  ZoneDetails,
  Zones,
} from "./routePages";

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

import { APP_ROUTES, ROLE_DESTINATIONS } from "../shared/routes/routePaths";
import { AccessDeniedPage, MaintenancePage, NotFoundPage } from "../shared/routes/UtilityPages";

const loadingPage = <LoadingState label="Loading page..." />;

function lazyElement(element: ReactNode) {
  return <Suspense fallback={loadingPage}>{element}</Suspense>;
}

export const router = createBrowserRouter([
  {
    path: APP_ROUTES.home,
    element: <HomeRedirect />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.auth.login,
    element: <Login />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.auth.forgotPassword,
    element: <ForgotPassword />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.auth.resetPasswordPattern,
    element: <ResetPassword />,
    errorElement: <RouteErrorBoundary />,
  },
  {
    path: APP_ROUTES.shared.profile,
    element: <ProfileRedirect />,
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
    element: <RequireRole role="end-user" />,
    children: [
      {
        path: APP_ROUTES.home,
        element: <AppLayout role="end-user" />,
        errorElement: <RouteErrorBoundary />,
        children: [
          { path: "user/dashboard", element: lazyElement(<Dashboard />) },
          { path: "user/bills", element: lazyElement(<Bills />) },
          { path: "user/bills/:billId", element: lazyElement(<BillDetails />) },
          { path: "user/readings", element: lazyElement(<MeterData />) },
          { path: "user/meter-data", element: <Navigate to={APP_ROUTES.user.readings} replace /> },
          { path: "user/notifications", element: lazyElement(<UserAlerts />) },
          { path: "user/alerts", element: <Navigate to={APP_ROUTES.user.notifications} replace /> },
          { path: "user/profile", element: lazyElement(<Profile />) },
        ],
      },
    ],
  },

  // Zone Admin routes
  {
    element: <RequireRole role="zone" />,
    children: [
      {
        path: APP_ROUTES.zone.root,
        element: <AppLayout role="zone" />,
        errorElement: <RouteErrorBoundary />,
        children: [
          {
            index: true,
            element: <Navigate to={ROLE_DESTINATIONS.zone} replace />,
          },
          { path: "dashboard", element: lazyElement(<ZoneDashboard />) },
          { path: "profile", element: lazyElement(<AccountProfilePage role="zone" />) },
          { path: "meters", element: lazyElement(<MeterManagement />) },
          { path: "meters/:meterId", element: lazyElement(<MeterDetails />) },
          { path: "users", element: lazyElement(<UserManagement />) },
          { path: "reports", element: lazyElement(<ZoneReports />) },
          { path: "alerts", element: lazyElement(<ZoneAlerts />) },
          { path: "settings", element: lazyElement(<ZoneSettings />) },
        ],
      },
    ],
  },

  // Enterprise routes
  {
    element: <RequireRole role="enterprise" />,
    children: [
      {
        path: APP_ROUTES.enterprise.root,
        element: <AppLayout role="enterprise" />,
        errorElement: <RouteErrorBoundary />,
        children: [
          {
            index: true,
            element: <Navigate to={ROLE_DESTINATIONS.enterprise} replace />,
          },
          { path: "dashboard", element: lazyElement(<EnterpriseDashboard />) },
          { path: "profile", element: lazyElement(<AccountProfilePage role="enterprise" />) },
          { path: "zones", element: lazyElement(<Zones />) },
          { path: "zones/:zoneId", element: lazyElement(<ZoneDetails />) },
          { path: "users", element: lazyElement(<Users />) },
          { path: "meters", element: lazyElement(<Meters />) },
          { path: "reports", element: lazyElement(<Reports />) },
          { path: "alerts", element: lazyElement(<Alerts />) },
          { path: "audit-logs", element: lazyElement(<AuditLogs />) },
          { path: "settings", element: lazyElement(<Settings />) },
        ],
      },
    ],
  },
  {
    path: "*",
    element: <NotFoundPage />,
    errorElement: <RouteErrorBoundary />,
  },
]);
