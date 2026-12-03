import axios from "axios";
import API, { clearAuthToken, setAuthToken } from "../../../services/http";
import type { AuthResult, AuthRole, AuthUser } from "../types/auth";
import {
  authenticateAgainstDirectory,
  clearStoredUser as clearStoredUserRecord,
  getStoredUser,
  storeUser,
  type DirectoryAccount,
  type StoredAccountRecord,
} from "./authLogic";

export {
  authenticateAgainstDirectory,
  getStoredUser,
  storeUser,
  type DirectoryAccount,
  type StoredAccountRecord,
};

export function clearStoredUser(): void {
  clearStoredUserRecord();
  clearAuthToken();
}

export function getAccountCollectionPath(role: AuthRole): string {
  if (role === "end-user") return "/customers";
  if (role === "zone") return "/users";
  return "/users";
}

export async function authenticate(
  email: string,
  password: string,
): Promise<AuthResult> {
  try {
    const response = await API.post<{ token: string; user: AuthUser }>(
      "/auth/login",
      { email, password },
    );
    setAuthToken(response.data.token);
    return { ok: true, user: response.data.user };
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      const msg =
        (err.response?.data as { message?: string } | undefined)?.message ??
        "Unable to sign in.";
      if (status === 403) {
        return { ok: false, reason: "DEACTIVATED", message: msg };
      }
      if (msg.toLowerCase().includes("no account")) {
        return { ok: false, reason: "UNKNOWN_EMAIL", message: msg };
      }
      return { ok: false, reason: "WRONG_PASSWORD", message: msg };
    }
    return {
      ok: false,
      reason: "WRONG_PASSWORD",
      message: "Unable to reach authentication server.",
    };
  }
}

export async function verifyActiveSession(
  user: AuthUser,
): Promise<AuthUser | null> {
  try {
    const response = await API.get<AuthUser>("/auth/me");
    if (!response.data || response.data.status !== "Active") {
      return null;
    }
    return response.data;
  } catch {
    return user.status === "Active" ? null : null;
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail) return;
  await API.post("/auth/forgot-password", { email: normalizedEmail });
}

export async function validateResetToken(token: string): Promise<{
  valid: boolean;
  reason?: string;
}> {
  if (!token.trim()) {
    return { valid: false, reason: "This reset link is invalid." };
  }
  const response = await API.get<{ valid: boolean; reason?: string }>(
    "/auth/validate-reset-token",
    { params: { token } },
  );
  return response.data;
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

  try {
    const response = await API.post<{ message: string }>(
      "/auth/reset-password",
      { token, newPassword },
    );
    return { ok: true, message: response.data.message };
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const msg =
        (err.response?.data as { message?: string } | undefined)?.message ??
        "This reset link is invalid or has expired.";
      return { ok: false, message: msg };
    }
    return { ok: false, message: "Unable to reset password." };
  }
}
