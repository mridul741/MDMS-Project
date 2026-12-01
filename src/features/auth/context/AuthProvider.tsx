import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { AuthContextValue, AuthResult, AuthUser } from "../types/auth";
import {
  authenticate,
  clearStoredUser,
  getStoredUser,
  storeUser,
  verifyActiveSession,
} from "../services/authService";
import { AuthContext } from "./AuthContext";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getStoredUser);

  const logout = useCallback(() => {
    clearStoredUser();
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    const stored = getStoredUser();
    if (!stored) return;

    verifyActiveSession(stored).then((verified) => {
      if (!active) return;
      if (!verified) {
        clearStoredUser();
        setUser(null);
        return;
      }
      storeUser(verified);
      setUser(verified);
    });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const result = await authenticate(email, password);
      if (result.ok) {
        storeUser(result.user);
        setUser(result.user);
      }
      return result;
    },
    [],
  );

  const value: AuthContextValue = {
    user,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
