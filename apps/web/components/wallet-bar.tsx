"use client";

// One account bar for the whole app (AGENTS 4.6, rung 3).
//
// Two connectors, on purpose:
//  - Wallet Standard (Phantom/Solflare/…) signs the Pact program calls: join,
//    leave early and votes.
//  - Pollar's email login is the seedless onboarding path and the sponsored
//    transfer into a member's inbox.
//
// Presentation only: signed out it is ONE "Sign in" button that opens a sheet
// with both options spelled out; signed in it is ONE row. The copy never claims
// a wallet is unnecessary for actions that need a signature.

import { useEffect, useState, type ReactNode } from "react";
import { usePollar } from "@pollar/react";
import { useHydrated } from "@/lib/use-clock";
import { useWallet } from "@/lib/solana/wallet";
import { shortAddress } from "@/lib/pact/format";
import { Button } from "./ui";

const pollarEnabled = Boolean(process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY);

type Identity = { kind: "wallet" | "email"; address: string };

type AccountOption = {
  key: string;
  label: string;
  onSelect: () => void | Promise<void>;
};

/** Mounts Pollar only in the browser, so the SSR pass never constructs it. */
export function WalletBar() {
  const mounted = useHydrated();
  return mounted && pollarEnabled ? <WalletBarWithEmail /> : <WalletBarWithWallet />;
}

function WalletBarWithWallet() {
  const { status, address, wallets, connect, disconnect } = useWallet();
  return (
    <AccountBar
      status={status}
      identity={address ? { kind: "wallet", address } : null}
      wallets={wallets.map((wallet) => ({ key: wallet.name, label: wallet.name, onSelect: () => void connect(wallet) }))}
      onSignOut={() => void disconnect()}
      email={null}
    />
  );
}

function WalletBarWithEmail() {
  const { status, address, wallets, connect, disconnect } = useWallet();
  const pollar = usePollar();
  const solana = pollar.wallets.find((wallet) => wallet.chain === "SOLANA");

  const identity: Identity | null = address
    ? { kind: "wallet", address }
    : pollar.isAuthenticated && solana
      ? { kind: "email", address: solana.address }
      : null;

  async function signOut() {
    if (address) await disconnect();
    if (pollar.isAuthenticated) await pollar.logout();
  }

  const email: AccountOption = {
    key: "email",
    label: "Continue with email",
    onSelect: () => void pollar.login({ provider: "google" }),
  };

  return (
    <AccountBar
      status={status}
      identity={identity}
      wallets={wallets.map((wallet) => ({ key: wallet.name, label: wallet.name, onSelect: () => void connect(wallet) }))}
      email={email}
      onSignOut={() => void signOut()}
      checkingEmail={pollar.isAuthenticated && !pollar.verified}
    />
  );
}

function AccountBar({
  status,
  identity,
  wallets,
  email,
  onSignOut,
  checkingEmail = false,
}: {
  status: ReturnType<typeof useWallet>["status"];
  identity: Identity | null;
  wallets: AccountOption[];
  email: AccountOption | null;
  onSignOut: () => void;
  checkingEmail?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // `pending` is the kit's idle/undiscovered state, not an attempt in flight.
  const connecting = status === "connecting" || status === "reconnecting" || status === "disconnecting";

  if (identity) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-hairline bg-white px-4 py-2.5">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-yield" />
        <span className="eyebrow shrink-0 text-[10px] text-muted">
          {identity.kind === "email" ? "Email" : "Wallet"}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold tabular-nums text-ink">
          {shortAddress(identity.address)}
        </span>
        {checkingEmail ? <span className="eyebrow text-[10px] text-muted">Checking…</span> : null}
        <Button variant="ghost" size="sm" onClick={onSignOut}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 rounded-xl border border-hairline bg-white px-4 py-2.5">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-hairline" />
        <span className="min-w-0 flex-1 truncate text-sm text-body-soft">
          {connecting ? "Signing in…" : "Not signed in"}
        </span>
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Sign in
        </Button>
      </div>
      {open ? (
        <SignInSheet email={email} wallets={wallets} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** Bottom sheet on a phone, centred dialog on a wide screen. */
function SignInSheet({
  email,
  wallets,
  onClose,
}: {
  email: AccountOption | null;
  wallets: AccountOption[];
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="signin-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl border border-hairline bg-white p-5 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow text-[11px] text-muted">Account</p>
            <h2 id="signin-title" className="display mt-2 text-[26px] text-ink">
              Sign in to Pact
            </h2>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            Close
          </Button>
        </div>

        <div className="mt-5 flex flex-col gap-3">
          {email ? (
            <OptionCard
              title="Continue with email"
              helper="For onboarding, adding money and sending it to a friend. Nothing to install."
              action={email.label}
              onSelect={email.onSelect}
              primary
            />
          ) : null}
          <OptionCard
            title="Use a wallet"
            helper="Phantom, Solflare or any supported browser wallet. Signs joining, leaving early and group votes."
            action={wallets.length > 0 ? null : "No browser wallet found"}
            onSelect={null}
          >
            {wallets.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {wallets.map((wallet) => (
                  <Button key={wallet.key} variant="secondary" size="sm" onClick={() => void wallet.onSelect()}>
                    {wallet.label}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-body-soft">
                Install a wallet to join a pact, leave early or vote. Email alone cannot sign those actions.
              </p>
            )}
          </OptionCard>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted">
          Email gets you in and moves money. Joining, leaving early and votes are signed by a wallet.
        </p>
      </div>
    </div>
  );
}

function OptionCard({
  title,
  helper,
  action,
  onSelect,
  primary = false,
  children,
}: {
  title: string;
  helper: string;
  action: string | null;
  onSelect: (() => void | Promise<void>) | null;
  primary?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={`rounded-2xl border p-4 ${primary ? "border-hairline bg-alabaster" : "border-hairline bg-white"}`}>
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 text-sm leading-relaxed text-body-soft">{helper}</p>
      {action && onSelect ? (
        <div className="mt-3">
          <Button variant={primary ? "primary" : "secondary"} size="sm" onClick={() => void onSelect()}>
            {action}
          </Button>
        </div>
      ) : null}
      {children}
    </div>
  );
}
