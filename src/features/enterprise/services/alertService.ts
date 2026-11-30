import API from "../../../services/http";
import type { Alert } from "../types/alert";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
} from "./listQuery";

export const getAlerts = () =>
  API.get<Alert[]>("/alerts");

export const getAlertsPage = (query: EnterpriseListQuery) =>
  getPagedResource<Alert>(
    "/alerts",
    query,
    ["id", "meterId", "title", "description"],
  );

export const getRecentCriticalAlerts = (perPage = 5) =>
  getPagedResource<Alert>(
    "/alerts",
    {
      page: 1,
      perPage,
      filters: { severity: "Critical" },
      sort: "timestamp",
      order: "desc",
    },
  );

export async function getAlertCounts() {
  const [total, critical, open, resolved] = await Promise.all([
    getResourceCount<Alert>("/alerts"),
    getResourceCount<Alert>("/alerts", { severity: "Critical" }),
    getResourceCount<Alert>("/alerts", { status: "Open" }),
    getResourceCount<Alert>("/alerts", { status: "Resolved" }),
  ]);
  return { total, critical, open, resolved };
}