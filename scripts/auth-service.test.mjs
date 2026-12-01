import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import bcrypt from "bcryptjs";
import {
  authenticateAgainstDirectory,
  clearStoredUser,
  getStoredUser,
  storeUser,
} from "../src/features/auth/services/authLogic.ts";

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

const passwordHash = bcrypt.hashSync("Password@123", 4);

const sampleDirectory = [
  {
    id: "EU001",
    name: "Aarav Kumar",
    email: "aarav@gmail.com",
    role: "end-user",
    zoneId: "Z001",
    status: "Active",
    passwordHash,
  },
  {
    id: "ZA001",
    name: "Zone Admin 1",
    email: "admin1@mdms.com",
    role: "zone",
    zoneId: "Z001",
    status: "Active",
    passwordHash,
  },
  {
    id: "ZA003",
    name: "Zone Admin 3",
    email: "admin3@mdms.com",
    role: "zone",
    zoneId: "Z003",
    status: "Inactive",
    passwordHash,
  },
  {
    id: "EA001",
    name: "Enterprise Admin",
    email: "admin@mdms.com",
    role: "enterprise",
    status: "Active",
    passwordHash,
  },
];

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage();
  globalThis.sessionStorage = new MemoryStorage();
});

test("directory accounts authenticate only with valid active credentials", () => {
  const endUser = authenticateAgainstDirectory(
    sampleDirectory,
    "AARAV@GMAIL.COM",
    "Password@123",
  );
  assert.equal(endUser.ok, true);
  if (endUser.ok) {
    assert.equal(endUser.user.id, "EU001");
    assert.equal(endUser.user.role, "end-user");
    assert.equal(endUser.user.zoneId, "Z001");
  }

  const zoneAdmin = authenticateAgainstDirectory(
    sampleDirectory,
    "admin1@mdms.com",
    "Password@123",
  );
  assert.equal(zoneAdmin.ok, true);
  if (zoneAdmin.ok) {
    assert.equal(zoneAdmin.user.role, "zone");
    assert.equal(zoneAdmin.user.zoneId, "Z001");
  }

  const enterprise = authenticateAgainstDirectory(
    sampleDirectory,
    "admin@mdms.com",
    "Password@123",
  );
  assert.equal(enterprise.ok, true);
  if (enterprise.ok) {
    assert.equal(enterprise.user.role, "enterprise");
    assert.equal(enterprise.user.zoneId, undefined);
  }
});

test("directory authentication returns typed failure reasons", () => {
  const unknown = authenticateAgainstDirectory(
    sampleDirectory,
    "missing@mdms.com",
    "Password@123",
  );
  assert.equal(unknown.ok, false);
  if (!unknown.ok) assert.equal(unknown.reason, "UNKNOWN_EMAIL");

  const wrongPassword = authenticateAgainstDirectory(
    sampleDirectory,
    "admin@mdms.com",
    "wrong-pass",
  );
  assert.equal(wrongPassword.ok, false);
  if (!wrongPassword.ok) assert.equal(wrongPassword.reason, "WRONG_PASSWORD");

  const deactivated = authenticateAgainstDirectory(
    sampleDirectory,
    "admin3@mdms.com",
    "Password@123",
  );
  assert.equal(deactivated.ok, false);
  if (!deactivated.ok) assert.equal(deactivated.reason, "DEACTIVATED");
});

test("stored session persists active user and clears on logout", () => {
  const user = {
    id: "ZA001",
    email: "admin1@mdms.com",
    name: "Zone Admin 1",
    role: "zone",
    zoneId: "Z001",
    status: "Active",
  };
  storeUser(user);
  assert.deepEqual(getStoredUser(), user);
  clearStoredUser();
  assert.equal(getStoredUser(), null);
});
