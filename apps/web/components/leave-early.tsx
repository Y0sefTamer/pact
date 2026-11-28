"use client";

// Leaving early is the one destructive moment in the product, so it is a
// confirmation on the soft-alert surface with exactly two choices: one
// destructive button and one way back. The copy says what the member keeps
// before it says what they give up (docs/brand.md).

import { formatUsdc } from "@/lib/pact/format";
import { Button } from "./ui";

export function LeaveEarlyConfirm({
  phase,
  deposit,
  interest,
  busy,
  onConfirm,
  onCancel,
}: {
  /** Before the start there is nothing to give up — the whole deposit comes back. */
  phase: "open" | "active";
  deposit: bigint;
  interest: bigint;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const penalty = interest > 0n ? interest : 0n;

  return (
    <div
      role="alertdialog"
      aria-label="Leave this pact early"
      className="rounded-2xl border border-alert-line bg-alert-tint p-5"
    >
      <p className="text-sm font-bold text-crimson">
        {phase === "open" ? "Leave before this pact starts?" : "Leave early?"}
      </p>

      {phase === "open" ? (
        <p className="mt-2 text-sm leading-relaxed text-crimson">
          You get all <strong className="tabular-nums">{formatUsdc(deposit)}</strong> back. The pact hasn&apos;t
          started, so there&apos;s no interest to give up and no cost to anyone.
        </p>
      ) : (
        <p className="mt-2 text-sm leading-relaxed text-crimson">
          You keep your whole deposit. You give up the interest you&apos;ve earned, which goes to the friends who
          stay.
        </p>
      )}

      <dl className="mt-4 space-y-1.5 border-t border-alert-line pt-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-crimson">Back in your wallet</dt>
          <dd className="font-bold tabular-nums text-ink">{formatUsdc(deposit)}</dd>
        </div>
        {phase === "active" ? (
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-crimson">Interest you give up</dt>
            <dd className="font-bold tabular-nums text-ink">{formatUsdc(penalty, { precise: penalty > 0n && penalty < 10_000n })}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button onClick={onConfirm} loading={busy} disabled={busy}>
          {busy ? "Leaving…" : phase === "open" ? "Leave and take it back" : "Leave early"}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          {phase === "open" ? "Keep my spot" : "Stay in the pact"}
        </Button>
      </div>
    </div>
  );
}
