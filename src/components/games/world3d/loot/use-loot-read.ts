import { useCallback, useEffect, useState } from "react";

type Read<Found> = { found: Found | null; hasFailed: boolean; retry(): void };

/// Попередній список лишається на екрані, поки читається наступний. `load` тримай сталим через useCallback.
export function useLootRead<Found>(load: (signal: AbortSignal) => Promise<Found>): Read<Found> {
  const [state, setState] = useState<{ found: Found | null; hasFailed: boolean }>({ found: null, hasFailed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    load(abort.signal).then(
      (found) => abort.signal.aborted || setState({ found, hasFailed: false }),
      () => abort.signal.aborted || setState((before) => ({ ...before, hasFailed: true })),
    );
    return () => abort.abort();
  }, [load, attempt]);
  return { ...state, retry: useCallback(() => setAttempt((count) => count + 1), []) };
}
