"use client";

import { useCallback, useEffect, useState } from "react";
import type { Address } from "@solana/kit";
import { createRpc, loadPact, type PactSnapshot, type Rpc } from "./read";
import { humanizeError } from "./errors";

/** Loads a pact snapshot for the connected viewer and refreshes it every 5 s. */
export function usePact(address: string, viewer: string | null) {
  // One RPC client per mount; a lazy initialiser keeps it render-safe.
  const [rpc] = useState<Rpc>(() => createRpc());

  const [snapshot, setSnapshot] = useState<PactSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const next = await loadPact(rpc, address as Address, (viewer as Address) ?? null);
      setSnapshot(next);
      setError(next ? null : "We couldn't find that pact.");
    } catch (cause) {
      setError(humanizeError(cause));
    } finally {
      setLoading(false);
    }
  }, [rpc, address, viewer]);

  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (!cancelled) void refresh();
    };
    // Kicked off the render path so the first load never cascades a setState.
    queueMicrotask(tick);
    const timer = setInterval(tick, 5_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refresh]);

  return { rpc, snapshot, loading, error, refresh };
}
