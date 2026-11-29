import { useState, type ReactNode } from "react";
import type { AuthContextValue, AuthRole } from "../types/auth";
import {
  authenticate,
  clearStoredUser,
  getDemoUserForRole,
  getStoredUser,
  storeUser,
} from "../services/authService";
import { AuthContext } from "./AuthContext";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState(getStoredUser);

  const value: AuthContextValue = {
    user,
    login: (email, password) => {
      const authenticatedUser = authenticate(email, password);
      if (!authenticatedUser) return null;
      storeUser(authenticatedUser);
      setUser(authenticatedUser);
      return authenticatedUser;
    },
    logout: () => {
      clearStoredUser();
      setUser(null);
    },
    switchRole: (role: AuthRole) => {
      const demoUser = getDemoUserForRole(role);
      if (!demoUser) throw new Error(`No demo account is configured for ${role}.`);
      storeUser(demoUser);
      setUser(demoUser);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
