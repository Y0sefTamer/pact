"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPact, programMint } from "@/lib/pact/actions";
import { createRpc } from "@/lib/pact/read";
import { humanizeError } from "@/lib/pact/errors";
import { completionPercent, TEMPLATES, visibleTemplates, type TemplatePreset } from "@/lib/pact/templates";
import { formatUsdc } from "@/lib/pact/format";
import { useWallet } from "@/lib/solana/wallet";
import { Button, Card, Eyebrow, Money, StatusBadge, TxState, type TxStatus } from "@/components/ui";

const windowLabel = (seconds: number) =>
  seconds >= 86_400
    ? `${Math.round(seconds / 86_400)} ${Math.round(seconds / 86_400) === 1 ? "day" : "days"}`
    : `${seconds} seconds`;

/** Sharp step box + display title: the one focus of each step. */
function StepHeader({ number, title, hint }: { number: string; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="display flex h-8 w-8 shrink-0 items-center justify-center rounded-none bg-crimson text-[14px] text-white">
        {number}
      </span>
      <div>
        <h2 className="display text-[22px] text-ink">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{hint}</p>
      </div>
    </div>
  );
}

export function NewPact({ showDemo }: { showDemo: boolean }) {
  const router = useRouter();
  const { address, signer } = useWallet();
  const [selected, setSelected] = useState<TemplatePreset | null>(null);
  const [status, setStatus] = useState<TxStatus>(null);
  const [busy, setBusy] = useState(false);

  const templates = showDemo ? TEMPLATES : visibleTemplates();

  async function handleCreate() {
    if (!selected || !signer) return;
    setBusy(true);
    setStatus({ kind: "pending", message: "Confirming on devnet…" });
    try {
      const ctx = { rpc: createRpc(), signer };
      const mint = await programMint(ctx);
      const { pactAddress } = await createPact(ctx, selected, mint);
      if (!pactAddress) throw new Error("create_pact returned no address");
      setStatus({ kind: "success", message: "Pact created. Share the link with your friends." });
      router.push(`/pact/${pactAddress}?created=1`);
    } catch (cause) {
      setStatus({ kind: "error", message: humanizeError(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link href="/" className="text-sm font-medium text-muted hover:text-ink">
          ← Back
        </Link>
        <Eyebrow tone="brand" className="mt-4">
          New pact
        </Eyebrow>
        <h1 className="display mt-3 text-[34px] text-ink">Pick a rhythm</h1>
        <p className="mt-3 text-sm leading-relaxed text-body-soft">
          Everyone in a pact deposits the same amount. The rhythm sets the amount, the join window and how long your
          money stays in.
        </p>
      </div>

      <section className="flex flex-col gap-4">
        <StepHeader number="01" title="Choose a rhythm" hint="Tap a card. You can still back out before you sign." />
        <div className="grid grid-cols-1 gap-3">
          {templates.map((template) => {
            const active = selected?.id === template.id;
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => setSelected(template)}
                aria-pressed={active}
                className={`flex flex-col rounded-2xl border p-5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson ${
                  active ? "border-crimson bg-white" : "border-hairline bg-white hover:border-muted-quiet"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span aria-hidden className="text-2xl leading-none">
                    {template.emoji}
                  </span>
                  {active ? <StatusBadge tone="positive">Selected</StatusBadge> : null}
                </div>
                <h3 className="display mt-4 text-[24px] text-ink">{template.name}</h3>
                <Money size="lg" className="mt-2">
                  {formatUsdc(template.minDepositBase)}
                </Money>
                <p className="mt-3 text-sm leading-relaxed text-body-soft">{template.blurb}</p>
                <p className="mt-2 text-xs leading-relaxed text-muted">{template.example}</p>
              </button>
            );
          })}
        </div>
      </section>

      {selected ? (
        <section className="flex flex-col gap-4">
          <StepHeader number="02" title="Check the rules" hint="Plain words, no fine print." />
          <Card>
            <p className="eyebrow text-[11px] text-muted">What you are agreeing to</p>
            <p className="mt-3 text-base leading-relaxed text-body">
              You deposit{" "}
              <strong className="font-semibold tabular-nums text-ink">{formatUsdc(selected.minDepositBase)}</strong> and
              your friends add the same. Everyone has {windowLabel(selected.joinWindowSecs)} to join and deposit.
            </p>
            <p className="mt-3 text-base leading-relaxed text-body">
              The money stays in for {windowLabel(selected.termSecs)} after the start date. You keep every dollar you put
              in, always.
            </p>
            <ul className="mt-4 space-y-2 border-t border-hairline pt-4 text-sm leading-relaxed text-body-soft">
              <li>Leave early and you lose the interest you earned so far. It goes to the people who stayed.</li>
              <li>
                If at least {completionPercent(selected.completionBps)}% of the group makes it to the end, everyone who
                stayed splits a group bonus.
              </li>
              <li>If you hit real hardship, the group can vote to let you out with your interest intact.</li>
            </ul>
            <p className="mt-4 text-xs text-muted">
              {selected.emoji} {selected.name} · {selected.maxMembers} people max · one hardship pass
            </p>
          </Card>

          {!address ? (
            <p className="rounded-xl border border-hairline bg-white px-4 py-3 text-sm text-body">
              Sign in with a wallet above to sign the pact into existence.
            </p>
          ) : null}

          <Button onClick={() => void handleCreate()} disabled={!address || busy} loading={busy}>
            {busy ? "Confirming…" : "Create the pact"}
          </Button>
          <TxState status={status} />
        </section>
      ) : null}
    </div>
  );
}
