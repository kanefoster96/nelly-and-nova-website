import { useCallback, useRef } from "react";

/**
 * One write at a time: `guard(fn)` runs fn unless the last one is still
 * going, so a second tap before the screen has redrawn (a disabled button
 * only greys out on the next render) never sends the same thing twice.
 * Returns undefined when a tap was ignored.
 */
export function useInFlight(): <T>(fn: () => Promise<T>) => Promise<T | undefined> {
  const busy = useRef(false);
  return useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (busy.current) return undefined;
    busy.current = true;
    try {
      return await fn();
    } finally {
      busy.current = false;
    }
  }, []);
}
