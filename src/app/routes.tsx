
import { Suspense, type ReactNode } from "react";
import { createBrowserRouter, Navigate } from "react-router-dom";

// Authentication
import Login from "../features/auth/pages/Login";
import ForgotPassword from "../features/auth/pages/ForgotPassword";
import ResetPassword from "../features/auth/pages/ResetPassword";
import DevMailbox from "../features/auth/pages/DevMailbox";
import RequireRole from "../features/auth/components/RequireRole";
import HomeRedirect from "../features/auth/components/HomeRedirect";

// End-user pages
import Dashboard from "../features/end-user/pages/Dashboard";
import Bills from "../features/end-user/pages/Bills";
import BillDetails from "../features/end-user/pages/BillDetails";
import PaymentHistory from "../features/end-user/pages/PaymentHistory";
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
    path: APP_ROUTES.auth.devMailbox,
    element: <DevMailbox />,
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
          { path: "user/dashboard", element: <Dashboard /> },
          { path: "user/bills", element: <Bills /> },
          { path: "user/bills/:billId", element: <BillDetails /> },
          { path: "user/payments", element: <PaymentHistory /> },
          { path: "user/readings", element: <MeterData /> },
          { path: "user/meter-data", element: <Navigate to={APP_ROUTES.user.readings} replace /> },
          { path: "user/notifications", element: <UserAlerts /> },
          { path: "user/alerts", element: <Navigate to={APP_ROUTES.user.notifications} replace /> },
          { path: "user/profile", element: <Profile /> },
          { path: "profile", element: <Navigate to={APP_ROUTES.user.profile} replace /> },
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
          { path: "dashboard", element: <EnterpriseDashboard /> },
          { path: "zones", element: <Zones /> },
          { path: "zones/:zoneId", element: <ZoneDetails /> },
          { path: "users", element: <Users /> },
          { path: "meters", element: <Meters /> },
          { path: "reports", element: <Reports /> },
          { path: "alerts", element: <Alerts /> },
          { path: "audit-logs", element: <AuditLogs /> },
          { path: "settings", element: <Settings /> },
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
