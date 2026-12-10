import API from "../../../services/http";
import type { Alert } from "../types/alert";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
} from "./listQuery";

export const getAlerts = () =>
  API.get<Alert[]>("/alerts");

/** Alert roll-up counts (critical = unresolved critical; unresolved = open + acknowledged). */
export interface AlertSummary {
  open: number;
  acknowledged: number;
  resolved: number;
  unresolved: number;
  critical: number;
  byZone: Array<{ zoneId: number; open: number; acknowledged: number; critical: number }>;
}

export const getAlertSummary = async () =>
  (await API.get<AlertSummary>("/alerts/summary")).data;

/** The newest alerts (server-side paging, so the full alert history is never downloaded). */
export const getRecentAlerts = async (count: number) =>
  (await API.get<{ data: Alert[] }>("/alerts", {
    params: { _page: 1, _per_page: count, _sort: "-timestamp" },
  })).data.data;

export const getAlertsPage = (query: EnterpriseListQuery) =>
  getPagedResource<Alert>(
    "/alerts",
    query,
    ["id", "meterId", "title", "description"],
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