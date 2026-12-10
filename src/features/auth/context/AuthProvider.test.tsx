import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "./AuthProvider";
import { useAuth } from "./useAuth";

// The HTTP client is mocked: logout reasons reach the server through POST /auth/logout, which is
// where the LOGOUT audit event is written (see AuthAuditEntriesTests on the backend).
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("../../../services/http", () => ({
  default: api,
  SESSION_EXPIRED_EVENT: "mdms:session-expired",
  getAuthToken: () => localStorage.getItem("mdms-auth-token"),
  setAuthToken: (token: string) => localStorage.setItem("mdms-auth-token", token),
  clearAuthToken: () => localStorage.removeItem("mdms-auth-token"),
}));

const USER = {
  id: "6",
  email: "customer01@mdms.local",
  name: "Kabir Verma",
  role: "end-user",
  zoneId: "1",
  status: "Active",
} as const;

function Probe() {
  const { user, logout } = useAuth();
  return (
    <div>
      <span data-testid="who">{user ? user.name : "signed out"}</span>
      <button type="button" onClick={() => void logout()}>Log out</button>
    </div>
  );
}

const settle = () => act(async () => {
  await vi.advanceTimersByTimeAsync(0);
});

function renderSignedIn(autoLogoutMinutes = 5) {
  api.get.mockImplementation(async (url: string) => {
    if (url === "/auth/me") return { data: USER };
    if (url === "/enterpriseSettings") return { data: { autoLogoutMinutes } };
    throw new Error(`unexpected GET ${url}`);
  });
  api.post.mockResolvedValue({ data: { message: "Logged out successfully." } });
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe("AuthProvider sign-out", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("mdms-auth-user", JSON.stringify(USER));
    localStorage.setItem("mdms-auth-token", "token-123");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("manual logout tells the server (reason manual) and clears the session", async () => {
    renderSignedIn();
    await settle();
    expect(screen.getByTestId("who").textContent).toBe("Kabir Verma");

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await settle();

    expect(api.post).toHaveBeenCalledWith("/auth/logout", { reason: "manual" }, expect.anything());
    expect(screen.getByTestId("who").textContent).toBe("signed out");
    expect(localStorage.getItem("mdms-auth-user")).toBeNull();
    expect(localStorage.getItem("mdms-auth-token")).toBeNull();
  });

  it("signs out automatically after the Enterprise idle limit (reason idle-timeout)", async () => {
    renderSignedIn(5);
    await settle();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000);
    });
    expect(api.post).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000 + 15_000);
    });

    expect(api.post).toHaveBeenCalledWith("/auth/logout", { reason: "idle-timeout" }, expect.anything());
    expect(screen.getByTestId("who").textContent).toBe("signed out");
    expect(JSON.parse(sessionStorage.getItem("mdms-logout-reason")!)).toEqual({ reason: "idle-timeout", minutes: 5 });
  });

  it("user activity keeps the session alive", async () => {
    renderSignedIn(5);
    await settle();

    for (let minute = 0; minute < 12; minute++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      fireEvent.pointerDown(window);
    }

    expect(api.post).not.toHaveBeenCalled();
    expect(screen.getByTestId("who").textContent).toBe("Kabir Verma");
  });

  it("an expired session signs out locally without calling the server (the server audits it)", async () => {
    renderSignedIn();
    await settle();

    act(() => {
      window.dispatchEvent(new CustomEvent("mdms:session-expired"));
    });

    expect(screen.getByTestId("who").textContent).toBe("signed out");
    expect(api.post).not.toHaveBeenCalled();
    expect(JSON.parse(sessionStorage.getItem("mdms-logout-reason")!).reason).toBe("session-expired");
  });

  it("still signs out locally if the server cannot be reached", async () => {
    renderSignedIn();
    await settle();
    api.post.mockRejectedValueOnce(new Error("Network Error"));

    fireEvent.click(screen.getByRole("button", { name: "Log out" }));
    await settle();

    expect(screen.getByTestId("who").textContent).toBe("signed out");
    expect(localStorage.getItem("mdms-auth-token")).toBeNull();
  });
});
