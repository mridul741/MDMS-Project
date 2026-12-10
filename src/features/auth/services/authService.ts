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

interface BackendLoginResponse {
  accessToken?: string;
  token?: string;
  userId?: number;
  name?: string;
  email?: string;
  role?: string;
  zoneId?: number | null;
  zoneName?: string | null;
  user?: AuthUser;
}

function mapBackendRole(role?: string): AuthRole {
  if (role === "EnterpriseAdmin" || role === "enterprise") return "enterprise";
  if (role === "ZoneAdmin" || role === "zone") return "zone";
  return "end-user";
}

export function clearStoredUser(): void {
  clearStoredUserRecord();
  clearAuthToken();
}

/**
 * Ends the session on the server (which records the LOGOUT audit event with the reason), then
 * clears it locally. The local sign-out always happens, even if the server call fails or is slow.
 */
export async function signOut(reason: "manual" | "idle-timeout" = "manual"): Promise<void> {
  try {
    await API.post("/auth/logout", { reason }, { timeout: 4000 });
  } catch {
    // Expired/revoked tokens are audited by the server when they are first rejected.
  } finally {
    clearStoredUser();
  }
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
    const response = await API.post<BackendLoginResponse>("/auth/login", {
      email,
      password,
    });
    const data = response.data;
    const token = data.accessToken ?? data.token ?? "";
    setAuthToken(token);

    const user: AuthUser = data.user ?? {
      id: String(data.userId ?? ""),
      email: data.email ?? email,
      name: data.name ?? email,
      role: mapBackendRole(data.role),
      ...(data.zoneId != null ? { zoneId: String(data.zoneId) } : {}),
      ...(data.zoneName ? { zoneName: data.zoneName } : {}),
      status: "Active",
    };

    return { ok: true, user };
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const status = err.response?.status;
      const body = err.response?.data as
        | { message?: string; detail?: string; title?: string }
        | undefined;
      const msg =
        body?.message ?? body?.detail ?? body?.title ?? "Unable to sign in.";
      if (status === 403 || msg.toLowerCase().includes("deactivated")) {
        return { ok: false, reason: "DEACTIVATED", message: msg };
      }
      if (msg.toLowerCase().includes("no account") || msg.toLowerCase().includes("not found")) {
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
  return { valid: true };
}

export async function completePasswordReset(
  token: string,
  newPassword: string,
  email = "",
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
      { email, token, newPassword },
    );
    return { ok: true, message: response.data.message };
  } catch (err) {
    if (axios.isAxiosError(err)) {
      const body = err.response?.data as
        | { message?: string; detail?: string }
        | undefined;
      return {
        ok: false,
        message:
          body?.message ??
          body?.detail ??
          "This reset link is invalid or has expired.",
      };
    }
    return { ok: false, message: "Unable to reset password." };
  }
}
