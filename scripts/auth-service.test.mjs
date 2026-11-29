import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  authenticate,
  createPasswordResetToken,
  getDemoUserForRole,
  getStoredUser,
  resetPassword,
  storeUser,
} from "../src/features/auth/services/authService.ts";

class MemoryStorage {
  #values = new Map();

  getItem(key) {
    return this.#values.get(key) ?? null;
  }

  setItem(key, value) {
    this.#values.set(key, String(value));
  }

  removeItem(key) {
    this.#values.delete(key);
  }
}

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
});

test("demo accounts authenticate only with matching credentials", () => {
  const accounts = [
    ["user@mdms.com", "user123", "end-user"],
    ["zone@mdms.com", "zone123", "zone"],
    ["enterprise@mdms.com", "enterprise123", "enterprise"],
  ];

  for (const [email, password, role] of accounts) {
    assert.equal(authenticate(email, password)?.role, role);
    assert.equal(authenticate(email, "incorrect"), null);
  }
});

test("demo sessions persist and role switching resolves the matching account", () => {
  const user = authenticate("user@mdms.com", "user123");
  assert.ok(user);
  storeUser(user);
  assert.deepEqual(getStoredUser(), user);
  assert.equal(getDemoUserForRole("enterprise")?.email, "enterprise@mdms.com");
});

test("password reset updates the password and consumes its one-time token", () => {
  const token = createPasswordResetToken("user@mdms.com");
  assert.ok(token);
  assert.equal(resetPassword(token, "new-user-password"), true);
  assert.equal(authenticate("user@mdms.com", "user123"), null);
  assert.equal(
    authenticate("user@mdms.com", "new-user-password")?.role,
    "end-user",
  );
  assert.equal(resetPassword(token, "another-password"), false);
});

test("password reset does not issue tokens for unknown accounts", () => {
  assert.equal(createPasswordResetToken("unknown@mdms.com"), null);
});
