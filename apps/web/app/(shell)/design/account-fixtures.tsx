"use client";

// The four account states, rendered with fixtures so the sign-in rules can be
// reviewed without a wallet extension. Same views the shell uses.

import { AccountChipsView, WalletGateView } from "@/components/account";
import { Eyebrow } from "@/components/ui";

const ADDRESS = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

const STATES = [
  {
    key: "neither",
    label: "Neither",
    note: "Nothing connected. Both chips are actions.",
    email: { signedIn: false, canUse: true },
    wallet: { ready: false, busy: false, address: null },
    noWallet: true,
  },
  {
    key: "email",
    label: "Email only",
    note: "The state that used to look finished: money works, signing does not.",
    email: { signedIn: true, canUse: true },
    wallet: { ready: false, busy: false, address: null },
    noWallet: true,
  },
  {
    key: "wallet",
    label: "Wallet only",
    note: "Signing works. Adding money still wants email or a transfer.",
    email: { signedIn: false, canUse: true },
    wallet: { ready: true, busy: false, address: ADDRESS },
    noWallet: false,
  },
  {
    key: "both",
    label: "Both",
    note: "The ready state: green on both chips, no gate.",
    email: { signedIn: true, canUse: true },
    wallet: { ready: true, busy: false, address: ADDRESS },
    noWallet: false,
  },
] as const;

export function AccountStateFixtures() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {STATES.map((state) => (
        <div key={state.key} className="overflow-hidden rounded-2xl border border-hairline">
          <div className="bg-ink p-4">
            <Eyebrow tone="dark">{state.label}</Eyebrow>
            <div className="mt-3">
              <AccountChipsView
                email={state.email}
                wallet={state.wallet}
                onEmail={() => undefined}
                onWallet={() => undefined}
              />
            </div>
          </div>
          <div className="bg-white p-4">
            {state.wallet.ready ? (
              <p className="text-sm leading-relaxed text-body-soft">Wallet ready — the gate is hidden.</p>
            ) : (
              <WalletGateView
                emailSignedIn={state.email.signedIn}
                walletReady={state.wallet.ready}
                noWallet={state.noWallet}
                action="create a pact"
                onConnect={() => undefined}
              />
            )}
            <p className="mt-3 text-xs leading-relaxed text-muted">{state.note}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
