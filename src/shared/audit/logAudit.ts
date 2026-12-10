import API from "../../services/http";
import { createAuditLogger } from "./auditCore";

export type {
  AuditAction,
  AuditEventInput,
  AuditLog,
  AuditResult,
  KnownAuditAction,
} from "./auditCore";
export { AUDIT_ACTIONS } from "./auditCore";

/**
 * Records an audit event for the signed-in user (POST /api/audit-logs). Never throws.
 *
 *   void logAudit({
 *     action: "EXPORT",
 *     resourceType: "AuditLogs",
 *     description: "Exported 120 audit events to CSV",
 *     metadata: { rows: 120, format: "csv" },
 *   });
 */
export const logAudit = createAuditLogger(
  (payload) => API.post("/audit-logs", payload, { timeout: 5000 }),
  {
    onError: (error, input) => console.warn(`[audit] ${input.action} on ${input.resourceType} not recorded.`, error),
  },
);
