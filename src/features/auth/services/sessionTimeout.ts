/**
 * Inactivity auto-logout rules (Enterprise setting "Auto Logout Minutes").
 * Pure helpers so they can be unit-tested; the timer lives in AuthProvider.
 */

/** Last user activity (ms since epoch), shared by all open tabs. */
export const LAST_ACTIVITY_KEY = "mdms-last-activity";
/** Why the last session ended, shown once on the login page. */
export const LOGOUT_REASON_KEY = "mdms-logout-reason";

export type LogoutReason = "manual" | "idle-timeout" | "session-expired";

export const DEFAULT_AUTO_LOGOUT_MINUTES = 30;
export const MIN_AUTO_LOGOUT_MINUTES = 5;
export const MAX_AUTO_LOGOUT_MINUTES = 1440;

/** Clamps the setting to the allowed range (5–1440); invalid values use the default (30). */
export function normalizeAutoLogoutMinutes(value: unknown): number {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) return DEFAULT_AUTO_LOGOUT_MINUTES;
  return Math.min(MAX_AUTO_LOGOUT_MINUTES, Math.max(MIN_AUTO_LOGOUT_MINUTES, Math.round(minutes)));
}

/** True when there has been no activity for `minutes` or more. */
export function isIdleExpired(lastActivityMs: number, minutes: number, nowMs: number): boolean {
  return nowMs - lastActivityMs >= minutes * 60_000;
}

/** Message for the login page after an automatic sign-out (null for a manual one). */
export function logoutReasonMessage(reason: string | null, minutes?: number): string | null {
  if (reason === "idle-timeout") {
    return `You were signed out after ${minutes ?? DEFAULT_AUTO_LOGOUT_MINUTES} minutes of inactivity.`;
  }
  if (reason === "session-expired") {
    return "Your session expired. Please sign in again.";
  }
  return null;
}
