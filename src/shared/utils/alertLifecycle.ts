/**
 * Alert lifecycle rules for the UI: Open → Acknowledged → Resolved, or Open → Resolved.
 * Mirrors Backend/MDMS.Domain/Services/AlertLifecycle.cs, which the API enforces; the UI
 * uses this to decide which actions to offer and to validate the note before sending.
 */

export type AlertLifecycleStatus = "Open" | "Acknowledged" | "Resolved";
export type AlertAction = "acknowledge" | "resolve";

export const ALERT_NOTE_MAX_LENGTH = 1000;

const ACTION_TARGET: Record<AlertAction, AlertLifecycleStatus> = {
  acknowledge: "Acknowledged",
  resolve: "Resolved",
};

const ALLOWED: ReadonlyArray<readonly [AlertLifecycleStatus, AlertLifecycleStatus]> = [
  ["Open", "Acknowledged"],
  ["Open", "Resolved"],
  ["Acknowledged", "Resolved"],
];

export function isAlertStatus(value: string): value is AlertLifecycleStatus {
  return value === "Open" || value === "Acknowledged" || value === "Resolved";
}

export function canTransition(from: string, to: string): boolean {
  return ALLOWED.some(([allowedFrom, allowedTo]) => allowedFrom === from && allowedTo === to);
}

/** Actions a Zone Admin can take on an alert in the given status. */
export function availableActions(status: string): AlertAction[] {
  return (Object.keys(ACTION_TARGET) as AlertAction[]).filter((action) =>
    canTransition(status, ACTION_TARGET[action]),
  );
}

export function targetStatus(action: AlertAction): AlertLifecycleStatus {
  return ACTION_TARGET[action];
}

/** Whether the action needs a note (resolve does; acknowledge does not). */
export function noteRequired(action: AlertAction): boolean {
  return action === "resolve";
}

/** Returns a user-facing error if the action is not allowed, or null if it is. */
export function validateAlertAction(
  status: string,
  action: AlertAction,
  note: string,
): string | null {
  const target = ACTION_TARGET[action];
  if (!canTransition(status, target)) {
    return `An alert that is ${status} cannot be ${target.toLowerCase()}.`;
  }
  const trimmed = note.trim();
  if (noteRequired(action) && trimmed.length === 0) {
    return "A note is required to resolve an alert.";
  }
  if (trimmed.length > ALERT_NOTE_MAX_LENGTH) {
    return `Notes can be at most ${ALERT_NOTE_MAX_LENGTH} characters.`;
  }
  return null;
}
