import assert from "node:assert/strict";
import test from "node:test";
import {
  AUDIT_ACTIONS,
  createAuditLogger,
  isKnownAuditAction,
  toAuditPayload,
} from "../src/shared/audit/auditCore.ts";

test("payload is normalised: action upper-cased, defaults applied, id stringified", () => {
  assert.deepEqual(
    toAuditPayload({ action: "export", resourceType: " AuditLogs ", resourceId: 42, description: " Exported 3 rows " }),
    { action: "EXPORT", resourceType: "AuditLogs", resourceId: "42", description: "Exported 3 rows", result: "SUCCESS" },
  );
  const withMeta = toAuditPayload({
    action: "BILL_GENERATED",
    resourceType: "Bill",
    description: "Generated",
    result: "FAILURE",
    metadata: { month: "2026-11" },
  });
  assert.equal(withMeta.result, "FAILURE");
  assert.equal(withMeta.resourceId, null);
  assert.deepEqual(withMeta.metadata, { month: "2026-11" });
});

test("invalid events are rejected with a clear message", () => {
  assert.throws(() => toAuditPayload({ action: "do stuff", resourceType: "X", description: "" }), /UPPER_SNAKE_CASE/);
  assert.throws(() => toAuditPayload({ action: "EXPORT", resourceType: "", description: "" }), /resourceType/);
  assert.throws(() => toAuditPayload({ action: "EXPORT", resourceType: "X", description: "", result: "OK" }), /SUCCESS or FAILURE/);
  assert.throws(() => toAuditPayload({ action: "EXPORT", resourceType: "X", description: "", metadata: [1] }), /plain object/);
  assert.throws(
    () => toAuditPayload({ action: "EXPORT", resourceType: "X", description: "", metadata: { blob: "x".repeat(5000) } }),
    /larger than/,
  );
});

test("logAudit sends the payload and resolves true", async () => {
  const sent = [];
  const logAudit = createAuditLogger(async (payload) => { sent.push(payload); });
  assert.equal(await logAudit({ action: "LOGIN", resourceType: "Session", description: "Signed in" }), true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].action, "LOGIN");
});

test("logAudit never throws: transport failures and bad input resolve false", async () => {
  const errors = [];
  const failing = createAuditLogger(
    async () => { throw new Error("network down"); },
    { onError: (error) => errors.push(error.message) },
  );
  assert.equal(await failing({ action: "EXPORT", resourceType: "X", description: "" }), false);
  assert.equal(await failing({ action: "not valid", resourceType: "X", description: "" }), false);
  assert.equal(errors.length, 2);

  // Even a throwing error handler cannot break the caller.
  const noisy = createAuditLogger(
    async () => { throw new Error("boom"); },
    { onError: () => { throw new Error("handler failed"); } },
  );
  assert.equal(await noisy({ action: "EXPORT", resourceType: "X", description: "" }), false);
});

test("shared action vocabulary matches the spec", () => {
  for (const action of [
    "LOGIN", "LOGOUT", "CREATE", "UPDATE", "ACTIVATE", "DEACTIVATE", "IMPORT", "EXPORT",
    "ALERT_ACKNOWLEDGE", "ALERT_RESOLVE", "ALERT_CREATED", "BILL_GENERATED", "PAYMENT_RECORDED",
  ]) {
    assert.ok(AUDIT_ACTIONS.includes(action), action);
    assert.ok(isKnownAuditAction(action));
  }
  assert.ok(!isKnownAuditAction("VIEW_BILL"));
});
