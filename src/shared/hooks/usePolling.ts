import { useCallback, useEffect, useRef, useState } from "react";
import { startPoller, type PollContext, type PollerHandle } from "../utils/poller";

export type { PollContext } from "../utils/poller";

export const DEFAULT_POLL_INTERVAL_MS = 10_000;

export interface PollingOptions {
  /** Delay between the end of one poll and the start of the next. Default 10 s. */
  intervalMs?: number;
  /** Set false to stop polling (e.g. until the user is known). Default true. */
  enabled?: boolean;
  /** Restart polling from scratch (dropping previous data) when this changes, e.g. a user id. */
  key?: string | number;
}

export interface PollingState<T> {
  /** Last successfully fetched data; kept when later polls fail. */
  data: T | undefined;
  /** Error from the most recent poll, cleared by the next success. */
  error: Error | null;
  /** When the last successful poll completed. */
  lastSuccessAt: Date | null;
}

export interface PollingResult<T> extends PollingState<T> {
  /** Poll right away (e.g. after the user changed something); never overlaps a running poll. */
  refresh: () => void;
}

interface InternalState<T> extends PollingState<T> {
  key: string | number | undefined;
}

/**
 * Polls `fetchFn` about every `intervalMs` while the component is mounted.
 * Requests never overlap, polling pauses while the tab is hidden, the in-flight request is
 * aborted when the component unmounts, and the last good data survives failed polls.
 */
export function usePolling<T>(
  fetchFn: (context: PollContext<T>) => Promise<T>,
  { intervalMs = DEFAULT_POLL_INTERVAL_MS, enabled = true, key }: PollingOptions = {},
): PollingResult<T> {
  const fetchRef = useRef(fetchFn);
  const pollerRef = useRef<PollerHandle | null>(null);
  useEffect(() => {
    fetchRef.current = fetchFn;
  });
  const refresh = useCallback(() => pollerRef.current?.pollNow(), []);

  const [state, setState] = useState<InternalState<T>>({
    key,
    data: undefined,
    error: null,
    lastSuccessAt: null,
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const poller = startPoller<T>({
      intervalMs,
      fetch: (context) => fetchRef.current(context),
      onSuccess: (data) => setState({ key, data, error: null, lastSuccessAt: new Date() }),
      onError: (error) =>
        setState((current) =>
          current.key === key
            ? { ...current, error }
            : { key, data: undefined, lastSuccessAt: null, error },
        ),
    });
    pollerRef.current = poller;
    return () => {
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [enabled, intervalMs, key]);

  // Never expose data that belongs to a previous key (e.g. another user).
  if (state.key !== key) {
    return { data: undefined, error: null, lastSuccessAt: null, refresh };
  }
  return { data: state.data, error: state.error, lastSuccessAt: state.lastSuccessAt, refresh };
}
