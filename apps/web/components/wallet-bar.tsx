"use client";

// Account + Pollar bar. Two connectors, on purpose (AGENTS 4.6, rung 3):
//  - Wallet Standard (Phantom/Solflare) signs the Pact program calls.
//  - Pollar is the seedless onboarding path and the sponsored transfer into a
//    member's inbox.
//
// Visible copy stays consumer-friendly: "sign in", never "connect wallet".

import { usePollar } from "@pollar/react";
import { useHydrated } from "@/lib/use-clock";
import { useWallet } from "@/lib/solana/wallet";
import { shortAddress } from "@/lib/pact/format";
import { Button } from "./ui";

const pollarEnabled = Boolean(process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY);

export function WalletBar() {
  const { status, address, wallets, connect, disconnect } = useWallet();
  const ready = status === "connected" && address;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-white px-4 py-3">
        <div className="min-w-0">
          <div className="eyebrow text-[11px] text-muted">Your account</div>
          <div className="mt-1 truncate text-sm font-semibold text-ink">
            {ready
              ? shortAddress(address!)
              : status === "reconnecting" || status === "pending"
                ? "Signing in…"
                : "Not signed in"}
          </div>
        </div>
        {ready ? (
          <Button variant="ghost" size="sm" onClick={() => void disconnect()}>
            Sign out
          </Button>
        ) : wallets.length > 0 ? (
          <div className="flex flex-wrap justify-end gap-2">
            {wallets.map((wallet) => (
              <Button key={wallet.name} variant="secondary" size="sm" onClick={() => void connect(wallet)}>
                Sign in with {wallet.name}
              </Button>
            ))}
          </div>
        ) : (
          <span className="text-right text-xs leading-snug text-muted">
            No wallet in this browser yet. You can still sign in below.
          </span>
        )}
      </div>
      <PollarSlot />
    </div>
  );
}

/** Pollar only mounts in the browser, so the SSR pass never constructs it. */
function PollarSlot() {
  const mounted = useHydrated();
  return mounted && pollarEnabled ? <PollarRow /> : null;
}

function PollarRow() {
  const { isAuthenticated, verified, wallets, login, logout } = usePollar();
  const solana = wallets.find((wallet) => wallet.chain === "SOLANA");

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-alabaster px-4 py-3">
      <div className="min-w-0">
        <div className="eyebrow text-[11px] text-muted">Pollar</div>
        <div className="mt-1 truncate text-sm font-semibold text-ink">
          {isAuthenticated && solana ? shortAddress(solana.address) : "Not signed in"}
        </div>
      </div>
      {isAuthenticated ? (
        <Button variant="ghost" size="sm" onClick={() => logout()}>
          Sign out
        </Button>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => login({ provider: "google" })}>
          Sign in with Google
        </Button>
      )}
      {isAuthenticated && !verified ? <span className="text-xs text-muted">Checking session…</span> : null}
    </div>
  );
}
