export type AuthRole = "end-user" | "zone" | "enterprise";

export type AccountStatus = "Active" | "Inactive";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: AuthRole;
  zoneId?: string;
  zoneName?: string;
  status: AccountStatus;
}

export type AuthFailureReason =
  | "UNKNOWN_EMAIL"
  | "WRONG_PASSWORD"
  | "DEACTIVATED";

export type AuthResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: AuthFailureReason; message: string };

export interface AuthContextValue {
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<AuthResult>;
  /** Signs out (server + local). Reason defaults to "manual". */
  logout: (reason?: "manual" | "idle-timeout") => Promise<void>;
}
