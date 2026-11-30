import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  authenticate,
  changeDemoPassword,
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
  assert.equal(authenticate("user@mdms.com", "user123")?.customerId, "EU001");
});

test("demo sessions persist and role switching resolves the matching account", () => {
  const user = authenticate("user@mdms.com", "user123");
  assert.ok(user);
  storeUser(user);
  assert.deepEqual(getStoredUser(), user);
  assert.equal(getDemoUserForRole("enterprise")?.email, "enterprise@mdms.com");
});

test("stored legacy end-user account resolves to the seeded customer", () => {
  localStorage.setItem("mdms-demo-accounts", JSON.stringify([
    {
      email: "user@mdms.com",
      password: "user123",
      role: "end-user",
      name: "Ananya Rao",
    },
  ]));

  assert.deepEqual(getDemoUserForRole("end-user"), {
    email: "user@mdms.com",
    name: "Aarav Kumar",
    role: "end-user",
    customerId: "EU001",
  });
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

test("demo password change requires the current password and saves the new one", () => {
  assert.equal(changeDemoPassword("user@mdms.com", "wrong-password", "new-user-password"), false);
  assert.equal(changeDemoPassword("user@mdms.com", "user123", "new-user-password"), true);
  assert.equal(authenticate("user@mdms.com", "user123"), null);
  assert.equal(authenticate("user@mdms.com", "new-user-password")?.customerId, "EU001");
});
