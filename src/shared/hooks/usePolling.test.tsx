import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePolling, type PollContext } from "./usePolling";

/** A promise the test resolves by hand, to simulate slow requests. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

let hidden = false;
function setHidden(next: boolean) {
  hidden = next;
  document.dispatchEvent(new Event("visibilitychange"));
}

function Probe({ fetchFn, intervalMs = 10_000 }: { fetchFn: (ctx: PollContext<string>) => Promise<string>; intervalMs?: number }) {
  const { data, error } = usePolling(fetchFn, { intervalMs });
  return (
    <div>
      <span data-testid="data">{data ?? "none"}</span>
      <span data-testid="error">{error?.message ?? ""}</span>
    </div>
  );
}

/** Advance fake time and let resolved promises run inside React's act(). */
const advance = (ms: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms);
});
const flush = () => act(async () => {
  await Promise.resolve();
});

describe("usePolling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fetches immediately and then about every interval", async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => `poll ${++n}`);
    render(<Probe fetchFn={fetchFn} />);

    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("data").textContent).toBe("poll 1");

    await advance(10_000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("data").textContent).toBe("poll 2");
  });

  it("stops polling and aborts the in-flight request on unmount", async () => {
    const pending = deferred<string>();
    let signal: AbortSignal | undefined;
    const fetchFn = vi.fn((ctx: PollContext<string>) => {
      signal = ctx.signal;
      return pending.promise;
    });
    const view = render(<Probe fetchFn={fetchFn} />);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(signal?.aborted).toBe(true);

    pending.resolve("late");
    await advance(60_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("pauses while the tab is hidden and polls right away when visible again", async () => {
    const fetchFn = vi.fn(async () => "ok");
    render(<Probe fetchFn={fetchFn} />);
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(1);

    act(() => setHidden(true));
    await advance(60_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    act(() => setHidden(false));
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(2);

    await advance(10_000);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("never starts a new request while one is still in flight", async () => {
    const slow = deferred<string>();
    const fetchFn = vi.fn()
      .mockImplementationOnce(() => slow.promise)
      .mockImplementation(async () => "next");
    render(<Probe fetchFn={fetchFn} />);

    // The first request takes 45 s; several intervals pass meanwhile.
    await advance(45_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await act(async () => {
      slow.resolve("first");
    });
    expect(screen.getByTestId("data").textContent).toBe("first");

    // The next poll is scheduled one full interval after the slow one finished.
    await advance(9_999);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("keeps the last good data when a poll fails", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce("good")
      .mockRejectedValueOnce(new Error("network down"));
    render(<Probe fetchFn={fetchFn} />);
    await flush();
    expect(screen.getByTestId("data").textContent).toBe("good");

    await advance(10_000);
    expect(screen.getByTestId("data").textContent).toBe("good");
    expect(screen.getByTestId("error").textContent).toBe("network down");
  });
});
