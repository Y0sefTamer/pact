"use client";

// Devnet SOL for the member's own fees.
//
// The fee payer of a member-signed instruction is the member's wallet (no
// relayer, AGENTS 4.6 rung 3), so a fresh Phantom with zero SOL cannot sign.
// This card sends a small capped drip from the server wallet. It never blocks
// the main action - it sits next to it and disappears once the wallet is funded.

import { useCallback, useEffect, useState } from "react";
import { createSolanaRpc, type Address } from "@solana/kit";
import { RPC_URL } from "@/lib/pact/config";
import { useWallet } from "@/lib/solana/wallet";
import { useHydrated } from "@/lib/use-clock";
import { Button, Card, Eyebrow } from "./ui";

/** Same threshold the route uses: under 0.02 SOL a wallet needs the drip. */
export const LOW_SOL_LAMPORTS = 20_000_000n;
const POLL_MS = 30_000;

export type SolDripStatus =
  | { kind: "idle" }
  | { kind: "pending" }
  | { kind: "success" }
  | { kind: "error"; message: string };

const rpc = createSolanaRpc(RPC_URL);

/** Pure view: the fixture in /design drives it without a wallet or network. */
export function SolDripView({
  visible,
  status,
  onDrip,
}: {
  visible: boolean;
  status: SolDripStatus;
  onDrip: () => void;
}) {
  if (!visible) return null;
  const pending = status.kind === "pending";

  return (
    <Card pad="lg">
      <Eyebrow tone="brand">Network fees</Eyebrow>
      <h2 className="display mt-2 text-[22px] text-ink">You need a little devnet SOL for network fees</h2>
      <p className="mt-2 text-sm leading-relaxed text-body-soft">
        Signing a pact costs a fraction of a cent in SOL. This sends 0.05 devnet SOL from the demo wallet - once per
        wallet, devnet only.
      </p>
      <div className="mt-4 max-w-[320px]">
        <Button onClick={onDrip} loading={pending} disabled={pending || status.kind === "success"}>
          {pending ? "Sending…" : status.kind === "success" ? "devnet SOL sent" : "Get devnet SOL"}
        </Button>
      </div>

      {status.kind === "success" ? (
        <p className="mt-3 flex items-center gap-2 text-sm font-medium text-ink" role="status" aria-live="polite">
          <span aria-hidden className="text-[15px] font-bold text-yield-deep">
            ✓
          </span>
          Done. Your wallet now has devnet SOL.
        </p>
      ) : null}

      {status.kind === "error" ? (
        <div className="mt-3" role="status" aria-live="polite">
          <p className="text-sm leading-relaxed text-crimson">{status.message}</p>
          <a
            href="https://faucet.solana.com"
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-xs font-semibold text-crimson underline underline-offset-2"
          >
            Open faucet.solana.com
          </a>
        </div>
      ) : null}
    </Card>
  );
}

/** The live card: watches the connected wallet's SOL balance and drips on tap. */
export function SolDripCard() {
  const hydrated = useHydrated();
  const { address } = useWallet();
  // Tagged with the owner so a stale read for a previous wallet can never show.
  const [reading, setReading] = useState<{ owner: string; value: bigint } | null>(null);
  const [status, setStatus] = useState<SolDripStatus>({ kind: "idle" });

  const readBalance = useCallback(async (owner: string) => {
    try {
      const { value } = await rpc.getBalance(owner as Address).send();
      setReading({ owner, value });
    } catch {
      setReading(null); // unknown balance: never nag about it
    }
  }, []);

  useEffect(() => {
    if (!hydrated || !address) return;
    let cancelled = false;
    const load = async () => {
      try {
        const { value } = await rpc.getBalance(address as Address).send();
        if (!cancelled) setReading({ owner: address, value });
      } catch {
        if (!cancelled) setReading(null);
      }
    };
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hydrated, address]);

  const balance = reading && reading.owner === address ? reading.value : null;
  const low = balance !== null && balance < LOW_SOL_LAMPORTS;
  const visible = Boolean(address) && (low || status.kind === "success" || status.kind === "error");

  async function drip() {
    if (!address) return;
    setStatus({ kind: "pending" });
    try {
      const response = await fetch("/api/drip", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !json.ok) throw new Error(json.error ?? "The drip didn't go through.");
      setStatus({ kind: "success" });
      await readBalance(address);
    } catch (error) {
      setStatus({ kind: "error", message: (error as Error).message });
    }
  }

  return <SolDripView visible={visible} status={status} onDrip={() => void drip()} />;
}
