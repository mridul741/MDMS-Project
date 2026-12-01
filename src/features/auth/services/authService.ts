import bcrypt from "bcryptjs";
import API from "../../../services/http";
import { APP_ROUTES } from "../../../shared/routes/routePaths";
import { sendPasswordResetEmail } from "../../../shared/services/emailService";
import type { AuthResult, AuthRole, AuthUser } from "../types/auth";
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

const RESET_TOKEN_LIFETIME_MS = 30 * 60 * 1000;

export interface PasswordResetTokenRecord {
  id: string;
  token: string;
  email: string;
  userId: string;
  role: AuthRole;
  expiresAt: number;
  used: boolean;
  createdAt: string;
}

export function getAccountCollectionPath(role: AuthRole): string {
  if (role === "end-user") return "/endUsers";
  if (role === "zone") return "/zoneAdmins";
  return "/enterpriseAdmins";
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
  const endpoint = `${getAccountCollectionPath(user.role)}/${encodeURIComponent(user.id)}`;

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

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return;

  const accounts = await fetchAllAccounts();
  const account = accounts.find(
    (candidate) => candidate.email.trim().toLowerCase() === normalizedEmail,
  );

  // Never reveal whether an email exists; silently return if not found.
  if (!account) return;

  const token = crypto.randomUUID();
  const record: PasswordResetTokenRecord = {
    id: token,
    token,
    email: account.email,
    userId: account.id,
    role: account.role,
    expiresAt: Date.now() + RESET_TOKEN_LIFETIME_MS,
    used: false,
    createdAt: new Date().toISOString(),
  };

  await API.post<PasswordResetTokenRecord>("/passwordResetTokens", record);
  await sendPasswordResetEmail({
    to: account.email,
    name: account.name,
    resetPath: APP_ROUTES.auth.resetPasswordForToken(token),
  });
}

export async function validateResetToken(token: string): Promise<{
  valid: boolean;
  reason?: string;
  record?: PasswordResetTokenRecord;
}> {
  if (!token.trim()) {
    return { valid: false, reason: "This reset link is invalid." };
  }

  const response = await API.get<PasswordResetTokenRecord[]>(
    "/passwordResetTokens",
    { params: { token } },
  );
  const record = response.data[0];

  if (!record) {
    return { valid: false, reason: "This reset link is invalid or does not exist." };
  }
  if (record.used) {
    return {
      valid: false,
      reason: "This reset link has already been used. Please request a new one.",
    };
  }
  if (record.expiresAt <= Date.now()) {
    return {
      valid: false,
      reason: "This reset link has expired. Please request a new one.",
    };
  }

  return { valid: true, record };
}

export async function completePasswordReset(
  token: string,
  newPassword: string,
): Promise<{ ok: boolean; message: string }> {
  if (newPassword.length < 8) {
    return {
      ok: false,
      message: "Password must be at least 8 characters long.",
    };
  }

  const validation = await validateResetToken(token);
  if (!validation.valid || !validation.record) {
    return {
      ok: false,
      message: validation.reason ?? "This reset link is invalid or has expired.",
    };
  }

  const { record } = validation;
  const passwordHash = bcrypt.hashSync(newPassword, 10);
  const userEndpoint = `${getAccountCollectionPath(record.role)}/${encodeURIComponent(record.userId)}`;

  await API.patch(userEndpoint, { passwordHash });
  await API.patch(`/passwordResetTokens/${encodeURIComponent(record.id)}`, {
    used: true,
  });

  return {
    ok: true,
    message: "Password updated. Sign in with your new password.",
  };
}
