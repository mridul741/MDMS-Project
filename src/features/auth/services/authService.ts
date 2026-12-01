import API from "../../../services/http";
import type { AuthResult, AuthUser } from "../types/auth";
import {
  authenticateAgainstDirectory,
  clearStoredUser,
  getStoredUser,
  storeUser,
  toAuthUser,
  type DirectoryAccount,
  type StoredAccountRecord,
} from "./authLogic";

export {
  authenticateAgainstDirectory,
  clearStoredUser,
  getStoredUser,
  storeUser,
  type DirectoryAccount,
  type StoredAccountRecord,
};

const RESET_TOKEN_STORAGE_KEY = "mdms-password-reset-tokens";
const RESET_TOKEN_LIFETIME_MS = 30 * 60 * 1000;

interface LegacyResetToken {
  email: string;
  expiresAt: number;
}

export async function fetchAllAccounts(): Promise<DirectoryAccount[]> {
  const [endUsersRes, zoneAdminsRes, enterpriseAdminsRes] = await Promise.all([
    API.get<StoredAccountRecord[]>("/endUsers"),
    API.get<StoredAccountRecord[]>("/zoneAdmins"),
    API.get<StoredAccountRecord[]>("/enterpriseAdmins"),
  ]);

  return [
    ...endUsersRes.data.map((record) => ({ ...record, role: "end-user" as const })),
    ...zoneAdminsRes.data.map((record) => ({ ...record, role: "zone" as const })),
    ...enterpriseAdminsRes.data.map((record) => ({
      ...record,
      role: "enterprise" as const,
    })),
  ];
}

export async function authenticate(
  email: string,
  password: string,
): Promise<AuthResult> {
  const accounts = await fetchAllAccounts();
  return authenticateAgainstDirectory(accounts, email, password);
}

export async function verifyActiveSession(
  user: AuthUser,
): Promise<AuthUser | null> {
  const endpoint =
    user.role === "end-user"
      ? `/endUsers/${encodeURIComponent(user.id)}`
      : user.role === "zone"
        ? `/zoneAdmins/${encodeURIComponent(user.id)}`
        : `/enterpriseAdmins/${encodeURIComponent(user.id)}`;

  try {
    const response = await API.get<StoredAccountRecord>(endpoint);
    const record = response.data;
    if (!record || record.status !== "Active") {
      return null;
    }
    return toAuthUser({ ...record, role: user.role });
  } catch {
    return null;
  }
}

function readLegacyResetTokens(): Record<string, LegacyResetToken> {
  const serialized = sessionStorage.getItem(RESET_TOKEN_STORAGE_KEY);
  if (!serialized) return {};
  try {
    const parsed: unknown = JSON.parse(serialized);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, LegacyResetToken>)
      : {};
  } catch {
    return {};
  }
}

// Temporary P0 bridge so ForgotPassword/ResetPassword compile until P1 wires /passwordResetTokens + email flow.
export function createPasswordResetToken(email: string): string | null {
  const tokens = readLegacyResetTokens();
  const token = crypto.randomUUID();
  tokens[token] = {
    email: email.trim().toLowerCase(),
    expiresAt: Date.now() + RESET_TOKEN_LIFETIME_MS,
  };
  sessionStorage.setItem(RESET_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  return token;
}

export function resetPassword(token: string, password: string): boolean {
  if (password.length < 8) return false;
  const tokens = readLegacyResetTokens();
  const entry = tokens[token];
  if (!entry || entry.expiresAt <= Date.now()) return false;
  delete tokens[token];
  sessionStorage.setItem(RESET_TOKEN_STORAGE_KEY, JSON.stringify(tokens));
  return true;
}
