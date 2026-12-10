import { useCallback, useEffect, useState, type ReactNode } from "react";
import API, { SESSION_EXPIRED_EVENT } from "../../../services/http";
import type { AuthContextValue, AuthResult, AuthUser } from "../types/auth";
import {
  authenticate,
  clearStoredUser,
  getStoredUser,
  signOut,
  storeUser,
  verifyActiveSession,
} from "../services/authService";
import {
  DEFAULT_AUTO_LOGOUT_MINUTES,
  LAST_ACTIVITY_KEY,
  LOGOUT_REASON_KEY,
  isIdleExpired,
  normalizeAutoLogoutMinutes,
} from "../services/sessionTimeout";
import { AuthContext } from "./AuthContext";

/** How often the idle timer is checked, and the minimum gap between activity writes. */
const IDLE_CHECK_MS = 15_000;
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"] as const;

function readLastActivity(): number {
  try {
    const value = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
    return Number.isFinite(value) && value > 0 ? value : Date.now();
  } catch {
    return Date.now();
  }
}

function writeLastActivity(ms: number): void {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(ms));
  } catch {
    // Storage unavailable: the timer still works per tab.
  }
}

function rememberLogoutReason(reason: string, minutes?: number): void {
  try {
    sessionStorage.setItem(LOGOUT_REASON_KEY, JSON.stringify({ reason, minutes }));
  } catch {
    // Only affects the login-page notice.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getStoredUser);

  const logout = useCallback(async (reason: "manual" | "idle-timeout" = "manual") => {
    setUser(null);
    await signOut(reason); // server records LOGOUT (manual / idle-timeout)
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

  // Expired or revoked token: the API rejected it (the server audits the expiry).
  useEffect(() => {
    const onExpired = () => {
      if (!getStoredUser()) return;
      rememberLogoutReason("session-expired");
      clearStoredUser();
      setUser(null);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  // Inactivity auto-logout using the Enterprise "Auto Logout Minutes" setting.
  useEffect(() => {
    if (!user) return undefined;
    let minutes = DEFAULT_AUTO_LOGOUT_MINUTES;
    let lastWrite = 0;
    let stopped = false;

    API.get<{ autoLogoutMinutes?: number }>("/enterpriseSettings")
      .then((response) => {
        minutes = normalizeAutoLogoutMinutes(response.data?.autoLogoutMinutes);
      })
      .catch(() => {
        // Keep the default.
      });

    const markActive = () => {
      const now = Date.now();
      if (now - lastWrite >= IDLE_CHECK_MS) {
        lastWrite = now;
        writeLastActivity(now);
      }
    };
    writeLastActivity(Date.now());
    ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, markActive, { passive: true }));

    const timer = window.setInterval(() => {
      if (stopped || !isIdleExpired(readLastActivity(), minutes, Date.now())) return;
      stopped = true;
      rememberLogoutReason("idle-timeout", minutes);
      void logout("idle-timeout");
    }, IDLE_CHECK_MS);

    return () => {
      stopped = true;
      window.clearInterval(timer);
      ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, markActive));
    };
  }, [logout, user]);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthResult> => {
      const result = await authenticate(email, password);
      if (result.ok) {
        storeUser(result.user);
        writeLastActivity(Date.now());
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
