import API from "../../../services/http";
import type { AuditLog } from "../types/auditLog";
import {
  getPagedResource,
  getResourceCount,
  type EnterpriseListQuery,
} from "./listQuery";

export const getAuditLogs = () =>
  API.get<AuditLog[]>("/auditLogs");

export const getAuditLogsPage = (query: EnterpriseListQuery) =>
  getPagedResource<AuditLog>(
    "/auditLogs",
    query,
    ["id", "user", "action", "resource"],
  );

export async function getAuditLogCounts() {
  const [total, success, failed] = await Promise.all([
    getResourceCount<AuditLog>("/auditLogs"),
    getResourceCount<AuditLog>("/auditLogs", { status: "Success" }),
    getResourceCount<AuditLog>("/auditLogs", { status: "Failed" }),
  ]);
  return { total, success, failed };
}