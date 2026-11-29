export type AuthRole = "end-user" | "zone" | "enterprise";

export interface AuthUser {
  email: string;
  name: string;
  role: AuthRole;
}

export interface AuthContextValue {
  user: AuthUser | null;
  login: (email: string, password: string) => AuthUser | null;
  logout: () => void;
  switchRole: (role: AuthRole) => void;
}
