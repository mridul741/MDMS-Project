import assert from "node:assert/strict";
import test from "node:test";
import {
  ALERT_NOTE_MAX_LENGTH,
  availableActions,
  canTransition,
  isAlertStatus,
  noteRequired,
  targetStatus,
  validateAlertAction,
} from "../src/shared/utils/alertLifecycle.ts";

// Must match Backend/MDMS.Domain/Services/AlertLifecycle.cs (and AlertLifecycleTests.cs).
const cases = [
  ["Open", "Acknowledged", true],
  ["Open", "Resolved", true],
  ["Acknowledged", "Resolved", true],
  ["Acknowledged", "Open", false],
  ["Resolved", "Open", false],
  ["Resolved", "Acknowledged", false],
  ["Open", "Open", false],
  ["Acknowledged", "Acknowledged", false],
  ["Resolved", "Resolved", false],
];

test("only forward transitions are allowed", () => {
  for (const [from, to, allowed] of cases) {
    assert.equal(canTransition(from, to), allowed, `${from} → ${to}`);
  }
});

test("available actions follow the status", () => {
  assert.deepEqual(availableActions("Open"), ["acknowledge", "resolve"]);
  assert.deepEqual(availableActions("Acknowledged"), ["resolve"]);
  assert.deepEqual(availableActions("Resolved"), []);
  assert.deepEqual(availableActions("Bogus"), []);
});

test("resolve needs a note, acknowledge does not", () => {
  assert.equal(noteRequired("resolve"), true);
  assert.equal(noteRequired("acknowledge"), false);
  assert.equal(targetStatus("acknowledge"), "Acknowledged");
  assert.equal(targetStatus("resolve"), "Resolved");

  assert.equal(validateAlertAction("Open", "acknowledge", ""), null);
  assert.match(validateAlertAction("Open", "resolve", "   "), /note is required/);
  assert.equal(validateAlertAction("Acknowledged", "resolve", "Meter replaced"), null);
});

test("invalid transitions and overlong notes are rejected", () => {
  assert.match(validateAlertAction("Resolved", "acknowledge", ""), /cannot be acknowledged/);
  assert.match(validateAlertAction("Resolved", "resolve", "again"), /cannot be resolved/);
  assert.match(validateAlertAction("Acknowledged", "acknowledge", ""), /cannot be acknowledged/);
  assert.match(
    validateAlertAction("Open", "acknowledge", "x".repeat(ALERT_NOTE_MAX_LENGTH + 1)),
    /at most 1000/,
  );
});

test("isAlertStatus recognises the three statuses", () => {
  assert.ok(isAlertStatus("Open"));
  assert.ok(isAlertStatus("Acknowledged"));
  assert.ok(isAlertStatus("Resolved"));
  assert.ok(!isAlertStatus("Pending"));
});
