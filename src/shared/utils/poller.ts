/**
 * Framework-free polling loop used by the usePolling hook (kept separate so it can be
 * unit-tested with fake timers).
 */

export interface PollContext<T> {
  /** Aborted when polling stops (component unmount / key change). */
  signal: AbortSignal;
  /** Result of the previous successful poll, for incremental fetches. */
  previous: T | undefined;
}

export interface VisibilitySource {
  isHidden(): boolean;
  /** Registers a listener for visibility changes; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

export interface PollerOptions<T> {
  fetch: (context: PollContext<T>) => Promise<T>;
  intervalMs: number;
  onSuccess: (data: T) => void;
  onError: (error: Error) => void;
  /** Defaults to document.visibilityState; "always visible" outside a browser. */
  visibility?: VisibilitySource;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { name, code } = error as { name?: string; code?: string };
  return name === "AbortError" || name === "CanceledError" || code === "ERR_CANCELED";
}

export const documentVisibility: VisibilitySource = {
  isHidden: () => typeof document !== "undefined" && document.hidden,
  subscribe(listener) {
    if (typeof document === "undefined") return () => undefined;
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
};

export interface PollerHandle {
  /** Cancels the timer and aborts any in-flight request. */
  stop(): void;
  /** Polls right away (after the in-flight request, if any), e.g. after a user action. */
  pollNow(): void;
}

/**
 * Polls immediately, then `intervalMs` after each poll settles, so requests never overlap.
 * While hidden, no new poll is scheduled; becoming visible polls right away.
 */
export function startPoller<T>({
  fetch,
  intervalMs,
  onSuccess,
  onError,
  visibility = documentVisibility,
}: PollerOptions<T>): PollerHandle {
  let stopped = false;
  let inFlight = false;
  let pollQueued = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;
  let previous: T | undefined;

  const schedule = () => {
    clearTimeout(timer);
    timer = undefined;
    if (stopped || visibility.isHidden()) return;
    if (pollQueued) {
      pollQueued = false;
      void poll();
      return;
    }
    timer = setTimeout(() => void poll(), intervalMs);
  };

  async function poll() {
    if (stopped || visibility.isHidden()) return;
    if (inFlight) {
      pollQueued = true;
      return;
    }
    clearTimeout(timer);
    timer = undefined;
    inFlight = true;
    controller = new AbortController();
    try {
      const data = await fetch({ signal: controller.signal, previous });
      if (stopped) return;
      previous = data;
      onSuccess(data);
    } catch (error) {
      if (stopped || isAbortError(error)) return;
      onError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      inFlight = false;
      controller = null;
      schedule();
    }
  }

  const unsubscribe = visibility.subscribe(() => {
    if (visibility.isHidden()) {
      clearTimeout(timer);
      timer = undefined;
    } else {
      void poll();
    }
  });

  void poll();

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      unsubscribe();
    },
    pollNow() {
      void poll();
    },
  };
}
