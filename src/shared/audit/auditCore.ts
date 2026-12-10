/**
 * Shared audit-log structure and logger core.
 *
 * Used by the frontend (src/shared/audit/logAudit.ts) and by the reading simulator
 * (scripts/reading-simulator.mjs), so it must stay free of imports and browser APIs.
 * The backend mirror is Backend/MDMS.Domain/Services/Audit.cs (AuditActions / AuditEntry).
 */

/** Shared action codes. New codes are allowed if they are UPPER_SNAKE_CASE (max 40 chars). */
export const AUDIT_ACTIONS = [
  "LOGIN",
  "LOGOUT",
  "CREATE",
  "UPDATE",
  "DELETE",
  "ACTIVATE",
  "DEACTIVATE",
  "IMPORT",
  "EXPORT",
  "ALERT_CREATED",
  "ALERT_ESCALATED",
  "ALERT_ACKNOWLEDGE",
  "ALERT_RESOLVE",
  "ALERT_NOTE",
  "BILL_GENERATED",
  "PAYMENT_RECORDED",
  "SIMULATOR_START",
  "SIMULATOR_STOP",
] as const;

export type KnownAuditAction = (typeof AUDIT_ACTIONS)[number];
/** A known action, or any other UPPER_SNAKE_CASE code. */
export type AuditAction = KnownAuditAction | (string & {});
export type AuditResult = "SUCCESS" | "FAILURE";

/** One audit event as stored and returned by GET /api/audit-logs. */
export interface AuditLog {
  id: string;
  /** UTC ISO timestamp. */
  timestamp: string;
  /** Domain user id; null for the system or the simulator. */
  actorId: number | null;
  actorName: string;
  /** EnterpriseAdmin | ZoneAdmin | Customer | System | Unknown */
  actorRole: string;
  action: AuditAction;
  /** e.g. "Meter", "Alert", "Bill", "Payment", "Session". */
  resourceType: string;
  resourceId: string | null;
  description: string;
  result: AuditResult;
  metadata?: Record<string, unknown> | null;
}

/**
 * What a caller passes to logAudit(). The actor and timestamp are added by the server from the
 * caller's sign-in, so they cannot be spoofed.
 */
export interface AuditEventInput {
  action: AuditAction;
  resourceType: string;
  resourceId?: string | number | null;
  description: string;
  /** Defaults to SUCCESS. */
  result?: AuditResult;
  /** Extra details as a small JSON object (max ~4 KB). */
  metadata?: Record<string, unknown>;
}

/** The validated payload sent to POST /api/audit-logs. */
export interface AuditEventPayload {
  action: string;
  resourceType: string;
  resourceId: string | null;
  description: string;
  result: AuditResult;
  metadata?: Record<string, unknown>;
}

export const AUDIT_ACTION_PATTERN = /^[A-Z][A-Z0-9_]{1,39}$/;
export const AUDIT_METADATA_MAX_CHARS = 4000;

export function isKnownAuditAction(action: string): action is KnownAuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(action);
}

/** Validates and normalises an event; throws an Error describing the first problem. */
export function toAuditPayload(input: AuditEventInput): AuditEventPayload {
  const action = String(input.action ?? "").trim().toUpperCase();
  if (!AUDIT_ACTION_PATTERN.test(action)) {
    throw new Error(`Invalid audit action "${input.action}": use UPPER_SNAKE_CASE, e.g. EXPORT.`);
  }

  const resourceType = String(input.resourceType ?? "").trim();
  if (!resourceType || resourceType.length > 60) {
    throw new Error("Audit resourceType is required (max 60 characters).");
  }

  const result = input.result ?? "SUCCESS";
  if (result !== "SUCCESS" && result !== "FAILURE") {
    throw new Error(`Invalid audit result "${String(result)}": use SUCCESS or FAILURE.`);
  }

  const payload: AuditEventPayload = {
    action,
    resourceType,
    resourceId:
      input.resourceId === undefined || input.resourceId === null || input.resourceId === ""
        ? null
        : String(input.resourceId).slice(0, 100),
    description: String(input.description ?? "").trim().slice(0, 500),
    result,
  };

  if (input.metadata !== undefined) {
    if (input.metadata === null || typeof input.metadata !== "object" || Array.isArray(input.metadata)) {
      throw new Error("Audit metadata must be a plain object.");
    }
    if (JSON.stringify(input.metadata).length > AUDIT_METADATA_MAX_CHARS) {
      throw new Error(`Audit metadata is larger than ${AUDIT_METADATA_MAX_CHARS} characters.`);
    }
    payload.metadata = input.metadata;
  }

  return payload;
}

export type AuditSender = (payload: AuditEventPayload) => Promise<unknown>;

export interface AuditLoggerOptions {
  /** Called when an event could not be validated or sent (default: console.warn). */
  onError?: (error: unknown, input: AuditEventInput) => void;
}

/**
 * Builds a logAudit() function around a transport. The returned function NEVER throws and never
 * rejects: it resolves to true when the event was accepted and false otherwise, so auditing can
 * never break the action being audited. Call it without awaiting if you do not need the result.
 */
export function createAuditLogger(send: AuditSender, { onError }: AuditLoggerOptions = {}) {
  const report = (error: unknown, input: AuditEventInput) => {
    try {
      (onError ?? ((e: unknown) => console.warn("[audit] event not recorded:", e)))(error, input);
    } catch {
      // A failing error handler must not break the caller either.
    }
  };

  return async function logAudit(input: AuditEventInput): Promise<boolean> {
    try {
      await send(toAuditPayload(input));
      return true;
    } catch (error) {
      report(error, input);
      return false;
    }
  };
}
