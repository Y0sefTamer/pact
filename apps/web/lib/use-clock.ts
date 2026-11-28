"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * `false` during the server render and the first client pass, `true` after
 * hydration. Lets browser-only providers (Pollar) avoid being constructed on the
 * server without a setState-in-effect cascade.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** Live unix-seconds clock that re-renders once per second; `null` on the server. */
export function useNow(intervalMs = 1_000): number | null {
  return useSyncExternalStore(
    (onChange) => {
      const timer = setInterval(onChange, intervalMs);
      return () => clearInterval(timer);
    },
    () => Math.floor(Date.now() / 1000),
    () => null,
  );
}
