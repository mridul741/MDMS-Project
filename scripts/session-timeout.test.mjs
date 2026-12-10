import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_AUTO_LOGOUT_MINUTES,
  isIdleExpired,
  logoutReasonMessage,
  normalizeAutoLogoutMinutes,
} from "../src/features/auth/services/sessionTimeout.ts";

test("auto-logout minutes are clamped to the allowed range", () => {
  assert.equal(normalizeAutoLogoutMinutes(30), 30);
  assert.equal(normalizeAutoLogoutMinutes("45"), 45);
  assert.equal(normalizeAutoLogoutMinutes(1), 5);
  assert.equal(normalizeAutoLogoutMinutes(99999), 1440);
  assert.equal(normalizeAutoLogoutMinutes(undefined), DEFAULT_AUTO_LOGOUT_MINUTES);
  assert.equal(normalizeAutoLogoutMinutes("abc"), DEFAULT_AUTO_LOGOUT_MINUTES);
  assert.equal(normalizeAutoLogoutMinutes(0), DEFAULT_AUTO_LOGOUT_MINUTES);
});

test("idle expiry triggers exactly at the configured minutes", () => {
  const last = Date.parse("2026-12-10T10:00:00Z");
  assert.equal(isIdleExpired(last, 30, last + 29 * 60_000), false);
  assert.equal(isIdleExpired(last, 30, last + 30 * 60_000), true);
  assert.equal(isIdleExpired(last, 5, last + 6 * 60_000), true);
});

test("login page explains automatic sign-outs only", () => {
  assert.match(logoutReasonMessage("idle-timeout", 15), /15 minutes of inactivity/);
  assert.match(logoutReasonMessage("session-expired"), /session expired/i);
  assert.equal(logoutReasonMessage("manual"), null);
  assert.equal(logoutReasonMessage(null), null);
});
