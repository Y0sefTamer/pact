"use client";

// The four devnet-SOL drip states, rendered from fixtures so they can be
// reviewed without a wallet or a live route. Same view the app uses.

import { SolDripView, type SolDripStatus } from "@/components/sol-drip";
import { Eyebrow } from "@/components/ui";

const STATES: { label: string; note: string; status: SolDripStatus }[] = [
  { label: "Needs SOL", note: "The default: wallet under 0.02 SOL, one crimson action.", status: { kind: "idle" } },
  { label: "Sending", note: "Pending: spinner in the button, label changes to Sending….", status: { kind: "pending" } },
  { label: "Sent", note: "Success: emerald check, the only green on the card.", status: { kind: "success" } },
  {
    label: "Failed",
    note: "Failure: human sentence plus the faucet.solana.com fallback.",
    status: { kind: "error", message: "This wallet already got devnet SOL from us." },
  },
];

export function SolDripFixtures() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {STATES.map((state) => (
        <div key={state.label}>
          <Eyebrow>{state.label}</Eyebrow>
          <div className="mt-2">
            <SolDripView visible status={state.status} onDrip={() => undefined} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">{state.note}</p>
        </div>
      ))}
    </div>
  );
}
