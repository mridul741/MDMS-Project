import axios from "axios";

const AUTH_TOKEN_KEY = "mdms-auth-token";

export function getAuthToken(): string | null {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(AUTH_TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  localStorage.removeItem(AUTH_TOKEN_KEY);
}

const API = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

API.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/** Fired when the API rejects the stored token (expired or revoked session). */
export const SESSION_EXPIRED_EVENT = "mdms:session-expired";

API.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const response = (error as { response?: { status?: number }; config?: { url?: string } }) ?? {};
    const url = String((error as { config?: { url?: string } })?.config?.url ?? "");
    // Sign-in and /auth/me handle their own 401s; anything else means the session is gone.
    if (response.response?.status === 401 && getAuthToken() && !url.includes("/auth/")) {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  },
);

export default API;
