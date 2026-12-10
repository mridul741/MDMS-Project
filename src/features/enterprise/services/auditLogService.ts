import API from "../../../services/http";
import type { AuditLog, AuditResult } from "../types/auditLog";

/** Filters for GET /api/audit-logs (server-side; empty values are not sent). */
export interface AuditLogQuery {
  page: number;
  limit: number;
  /** yyyy-MM-dd, whole days in the Enterprise time zone. */
  from?: string;
  to?: string;
  action?: string;
  /** Actor name (contains) or actor id. */
  user?: string;
  result?: AuditResult | "All";
  /** Free-text search: description, resource, actor, action, log id. */
  q?: string;
}

export interface AuditLogPage {
  data: AuditLog[];
  page: number;
  limit: number;
  total: number;
  pages: number;
  summary: { success: number; failure: number };
}

function toParams(query: AuditLogQuery) {
  const params: Record<string, string | number> = { _page: query.page, _limit: query.limit };
  for (const key of ["from", "to", "action", "user", "result", "q"] as const) {
    const value = query[key]?.toString().trim();
    if (value && value !== "All") params[key] = value;
  }
  return params;
}

/** One page of audit events, newest first. */
export const getAuditLogPage = async (query: AuditLogQuery, signal?: AbortSignal) =>
  (await API.get<AuditLogPage>("/audit-logs", { params: toParams(query), signal })).data;

/** Action codes for the filter (shared vocabulary + any recorded ones). */
export const getAuditActions = async () =>
  (await API.get<string[]>("/audit-logs/actions")).data;

/** Up to `max` events matching the filters (fetched page by page), for CSV/PDF export. */
export async function getAuditLogsForExport(
  query: Omit<AuditLogQuery, "page" | "limit">,
  max = 5000,
): Promise<{ rows: AuditLog[]; total: number }> {
  const rows: AuditLog[] = [];
  let total = 0;
  for (let page = 1; rows.length < max; page++) {
    const result = await getAuditLogPage({ ...query, page, limit: 100 });
    total = result.total;
    rows.push(...result.data);
    if (page >= result.pages || result.data.length === 0) break;
  }
  return { rows: rows.slice(0, max), total };
}
