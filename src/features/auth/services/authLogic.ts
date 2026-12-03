import bcrypt from "bcryptjs";
import type {
  AccountStatus,
  AuthResult,
  AuthRole,
  AuthUser,
} from "../types/auth";

export interface StoredAccountRecord {
  id: string;
  name: string;
  email: string;
  zoneId?: string;
  status: AccountStatus;
  passwordHash: string;
}

export interface DirectoryAccount extends StoredAccountRecord {
  role: AuthRole;
}

const SESSION_STORAGE_KEY = "mdms-auth-user";

const isAuthRole = (value: unknown): value is AuthRole =>
  value === "end-user" || value === "zone" || value === "enterprise";

const isAccountStatus = (value: unknown): value is AccountStatus =>
  value === "Active" || value === "Inactive";

export const toAuthUser = (account: DirectoryAccount): AuthUser => ({
  id: account.id,
  email: account.email,
  name: account.name,
  role: account.role,
  ...(account.zoneId ? { zoneId: account.zoneId } : {}),
  status: account.status,
});

export function authenticateAgainstDirectory(
  accounts: DirectoryAccount[],
  email: string,
  password: string,
): AuthResult {
  const normalizedEmail = email.trim().toLowerCase();
  const account = accounts.find(
    (candidate) => candidate.email.trim().toLowerCase() === normalizedEmail,
  );

  if (!account) {
    return {
      ok: false,
      reason: "UNKNOWN_EMAIL",
      message: "No account was found with that email address.",
    };
  }

  const passwordValid =
    typeof account.passwordHash === "string" &&
    account.passwordHash.length > 0 &&
    bcrypt.compareSync(password, account.passwordHash);

  if (!passwordValid) {
    return {
      ok: false,
      reason: "WRONG_PASSWORD",
      message: "Incorrect password. Please check your password and try again.",
    };
  }

  if (account.status !== "Active") {
    return {
      ok: false,
      reason: "DEACTIVATED",
      message:
        "This account has been deactivated. Contact your administrator for access.",
    };
  }

  return { ok: true, user: toAuthUser(account) };
}

export function getStoredUser(): AuthUser | null {
  const serialized = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!serialized) return null;

  try {
    const value: unknown = JSON.parse(serialized);
    if (!value || typeof value !== "object") {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    const candidate = value as Partial<AuthUser>;
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.email !== "string" ||
      typeof candidate.name !== "string" ||
      !isAuthRole(candidate.role) ||
      !isAccountStatus(candidate.status) ||
      candidate.status !== "Active"
    ) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    return {
      id: candidate.id,
      email: candidate.email,
      name: candidate.name,
      role: candidate.role,
      ...(typeof candidate.zoneId === "string"
        ? { zoneId: candidate.zoneId }
        : {}),
      ...(typeof candidate.zoneName === "string"
        ? { zoneName: candidate.zoneName }
        : {}),
      status: candidate.status,
    };
  } catch {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function storeUser(user: AuthUser): void {
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
}

export function clearStoredUser(): void {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}
