import { useState, useEffect, useRef, useCallback } from "react";

/**
 * Debounce a rapidly changing value (e.g. search queries, filter inputs).
 */
export function useDebouncedValue<T>(value: T, delayMs = 280): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Throttle a callback so repeated triggers (clicks, scroll, resize) execute at most once per limitMs.
 */
export function useThrottledCallback<T extends (...args: any[]) => any>(
  fn: T,
  limitMs = 500
): (...args: Parameters<T>) => void {
  const lastRunRef = useRef(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  return useCallback(
    (...args: Parameters<T>) => {
      const now = Date.now();
      if (now - lastRunRef.current >= limitMs) {
        lastRunRef.current = now;
        fnRef.current(...args);
      }
    },
    [limitMs]
  );
}

/**
 * Standalone throttle utility for DOM observers / event listeners.
 */
export function throttle<T extends (...args: any[]) => void>(
  fn: T,
  limitMs = 150
): (...args: Parameters<T>) => void {
  let lastRun = 0;
  let trailingTimer: ReturnType<typeof setTimeout> | null = null;

  return (...args: Parameters<T>) => {
    const now = Date.now();
    const remaining = limitMs - (now - lastRun);
    if (remaining <= 0) {
      if (trailingTimer) {
        clearTimeout(trailingTimer);
        trailingTimer = null;
      }
      lastRun = now;
      fn(...args);
    } else if (!trailingTimer) {
      trailingTimer = setTimeout(() => {
        lastRun = Date.now();
        trailingTimer = null;
        fn(...args);
      }, remaining);
    }
  };
}
