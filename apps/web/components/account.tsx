"use client";

// Account state for the whole app (AGENTS 4.6, rung 3), in one place:
//   Email  (Pollar)  — onboarding, adding money, sending it to the group.
//   Wallet (Standard) — signs create, join, leave early and votes.
//
// Both are surfaced as chips so the difference is visible before it blocks you.
// Presentation and gating messages only: every handler is the same one the app
// used before (Kit connect/disconnect, Pollar login/logout).

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePollar } from "@pollar/react";
import { useHydrated } from "@/lib/use-clock";
import { useWallet } from "@/lib/solana/wallet";
import { shortAddress } from "@/lib/pact/format";
import { Button } from "./ui";

const pollarEnabled = Boolean(process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY);

type Section = "email" | "wallet";

type AccountValue = {
  email: { signedIn: boolean; address: string | null; canUse: boolean };
  wallet: { ready: boolean; address: string | null; busy: boolean };
  wallets: { name: string; connect: () => void }[];
  loginEmail: (() => void) | null;
  signOut: () => void;
  open: (section?: Section) => void;
};

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error("useAccount must be used under <AccountProvider>");
  return value;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const mounted = useHydrated();
  const [sheet, setSheet] = useState<Section | null>(null);
  const open = (section: Section = "email") => setSheet(section);
  const close = () => setSheet(null);

  return mounted && pollarEnabled ? (
    <WithEmail sheet={sheet} open={open} close={close}>
      {children}
    </WithEmail>
  ) : (
    <WalletOnly sheet={sheet} open={open} close={close}>
      {children}
    </WalletOnly>
  );
}

type InnerProps = {
  sheet: Section | null;
  open: (section?: Section) => void;
  close: () => void;
  children: ReactNode;
};

function WalletOnly({ sheet, open, close, children }: InnerProps) {
  const { status, address, wallets, connect, disconnect } = useWallet();
  const value: AccountValue = {
    email: { signedIn: false, address: null, canUse: false },
    wallet: { ready: Boolean(address), address, busy: isBusy(status) },
    wallets: wallets.map((wallet) => ({ name: wallet.name, connect: () => void connect(wallet) })),
    loginEmail: null,
    signOut: () => void disconnect(),
    open,
  };
  return (
    <AccountContext.Provider value={value}>
      {children}
      {sheet ? <SignInSheet section={sheet} onClose={close} /> : null}
    </AccountContext.Provider>
  );
}

function WithEmail({ sheet, open, close, children }: InnerProps) {
  const { status, address, wallets, connect, disconnect } = useWallet();
  const pollar = usePollar();
  const solana = pollar.wallets.find((wallet) => wallet.chain === "SOLANA");
  const emailAddress = pollar.isAuthenticated && solana ? solana.address : null;

  const value: AccountValue = {
    email: { signedIn: Boolean(emailAddress), address: emailAddress, canUse: true },
    wallet: { ready: Boolean(address), address, busy: isBusy(status) },
    wallets: wallets.map((wallet) => ({ name: wallet.name, connect: () => void connect(wallet) })),
    loginEmail: () => void pollar.login({ provider: "google" }),
    signOut: () => {
      if (address) void disconnect();
      if (pollar.isAuthenticated) void pollar.logout();
    },
    open,
  };
  return (
    <AccountContext.Provider value={value}>
      {children}
      {sheet ? <SignInSheet section={sheet} onClose={close} /> : null}
    </AccountContext.Provider>
  );
}

// The kit reports "pending" for idle, so only these mean an attempt is in flight.
const isBusy = (status: string) => status === "connecting" || status === "reconnecting" || status === "disconnecting";

// ---------------------------------------------------------------------------
// Chips (a view with plain props, so /design can show all four states)

export type ChipsFixture = {
  email: { signedIn: boolean; canUse: boolean };
  wallet: { ready: boolean; busy: boolean; address: string | null };
  onEmail: () => void;
  onWallet: () => void;
};

const CHIP =
  "flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson";

export function AccountChipsView({ email, wallet, onEmail, onWallet }: ChipsFixture) {
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={onEmail}
        className={`${CHIP} border border-charcoal bg-charcoal hover:border-muted-quiet`}
      >
        <span
          aria-hidden
          className={`h-2 w-2 shrink-0 rounded-full ${email.signedIn ? "bg-yield-bright" : "bg-muted-quiet"}`}
        />
        <span className="min-w-0">
          <span className="block text-xs font-semibold leading-tight text-white">Email</span>
          <span className="block whitespace-nowrap text-[10px] leading-tight text-muted-quiet">
            {email.signedIn ? "Adds money" : email.canUse ? "Sign in" : "Unavailable"}
          </span>
        </span>
      </button>

      {wallet.ready ? (
        <button
          type="button"
          onClick={onWallet}
          className={`${CHIP} border border-charcoal bg-charcoal hover:border-muted-quiet`}
        >
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-yield-bright" />
          <span className="min-w-0">
            <span className="block text-xs font-semibold leading-tight text-white">Wallet</span>
            <span className="block whitespace-nowrap text-[10px] leading-tight tabular-nums text-muted-quiet">
              Joins &amp; votes
            </span>
          </span>
        </button>
      ) : (
        <button type="button" onClick={onWallet} className={`${CHIP} bg-crimson hover:bg-crimson/90`}>
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-white" />
          <span className="min-w-0">
            <span className="block whitespace-nowrap text-xs font-semibold leading-tight text-white">
              {wallet.busy ? "Connecting…" : "Connect wallet"}
            </span>
            <span className="block whitespace-nowrap text-[10px] leading-tight text-white/80">Joins &amp; votes</span>
          </span>
        </button>
      )}
    </div>
  );
}

export function AccountChips() {
  const { email, wallet, open, signOut } = useAccount();
  return (
    <AccountChipsView
      email={{ signedIn: email.signedIn, canUse: email.canUse }}
      wallet={{ ready: wallet.ready, busy: wallet.busy, address: wallet.address }}
      onEmail={() => (email.signedIn ? signOut() : open("email"))}
      onWallet={() => open("wallet")}
    />
  );
}

// ---------------------------------------------------------------------------
// Gate

export type GateFixture = {
  emailSignedIn: boolean;
  walletReady: boolean;
  /** True when no browser wallet is injected at all. */
  noWallet: boolean;
  onConnect: () => void;
};

export function WalletGateView({ emailSignedIn, walletReady, noWallet, onConnect }: GateFixture) {
  if (walletReady) return null;
  return (
    <div className="rounded-2xl border border-alert-line bg-alert-tint p-5">
      <p className="eyebrow text-[11px] text-crimson">Wallet needed</p>
      <h2 className="display mt-2 text-[24px] text-ink">Connect a wallet to continue</h2>
      <p className="mt-2 text-sm leading-relaxed text-body">
        {emailSignedIn
          ? "You're signed in with email, which adds money but can't sign this step."
          : "This step is signed by a wallet. Email on its own can't sign it."}
      </p>
      <div className="mt-4 max-w-[320px]">
        <Button onClick={onConnect}>Connect wallet</Button>
      </div>
      {noWallet ? (
        <p className="mt-3 text-xs leading-relaxed text-body-soft">
          No wallet found. Install Phantom, switch it to Solana Devnet, then reload.{" "}
          <a
            href="https://phantom.app/download"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-crimson underline underline-offset-2"
          >
            Get Phantom
          </a>
        </p>
      ) : null}
    </div>
  );
}

/** Shown wherever a wallet signature is required and the wallet is missing. */
export function WalletGate() {
  const { wallet, email, wallets, open } = useAccount();
  return (
    <WalletGateView
      emailSignedIn={email.signedIn}
      walletReady={wallet.ready}
      noWallet={wallets.length === 0}
      onConnect={() => open("wallet")}
    />
  );
}

// ---------------------------------------------------------------------------
// Sheet

function SignInSheet({ section, onClose }: { section: Section; onClose: () => void }) {
  const { email, wallet, wallets, loginEmail } = useAccount();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const walletFirst = section === "wallet";

  const emailBlock = (
    <div className="rounded-2xl border border-hairline bg-alabaster p-4">
      <p className="text-base font-semibold text-ink">Continue with email</p>
      <p className="mt-1 text-sm leading-relaxed text-body-soft">
        For onboarding, adding money and sending it to a friend. Nothing to install.
      </p>
      {email.signedIn ? (
        <p className="mt-3 text-xs font-medium text-yield-deep">Signed in. Adding money is ready.</p>
      ) : (
        <div className="mt-3">
          <Button size="sm" onClick={() => loginEmail?.()}>
            Continue with email
          </Button>
        </div>
      )}
    </div>
  );

  const walletBlock = (
    <div
      className={`rounded-2xl border bg-white p-4 ${
        walletFirst ? "border-crimson outline outline-2 outline-crimson" : "border-hairline"
      }`}
    >
      <p className="text-base font-semibold text-ink">Use a wallet</p>
      <p className="mt-1 text-sm leading-relaxed text-body-soft">
        Phantom, Solflare or any supported browser wallet. Signs creating, joining, leaving early and votes.
      </p>
      {wallet.ready ? (
        <p className="mt-2 text-xs font-medium tabular-nums text-yield-deep">
          Connected · {shortAddress(wallet.address ?? "")}
        </p>
      ) : null}
      {wallets.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {wallets.map((wallet) => (
            <Button key={wallet.name} variant="secondary" size="sm" onClick={wallet.connect}>
              {wallet.name}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-body-soft">
          No wallet found. Install Phantom, switch it to Solana Devnet, then reload.{" "}
          <a
            href="https://phantom.app/download"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-crimson underline underline-offset-2"
          >
            Get Phantom
          </a>
        </p>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4" onClick={onClose}>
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
          {walletFirst ? walletBlock : email.canUse ? emailBlock : null}
          {walletFirst ? (email.canUse ? emailBlock : null) : walletBlock}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted">
          Email gets you in and moves money. Creating, joining, leaving early and votes are signed by a wallet.
        </p>
      </div>
    </div>
  );
}
