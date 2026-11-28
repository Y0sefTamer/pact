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
import { PageHero } from "@/components/page-hero";
import { WalletGate } from "@/components/account";
import { SolDripCard } from "@/components/sol-drip";

const windowLabel = (seconds: number) =>
  seconds >= 86_400
    ? `${Math.round(seconds / 86_400)} ${Math.round(seconds / 86_400) === 1 ? "day" : "days"}`
    : `${seconds} seconds`;

/** Sharp step box + display title: the one focus of each step. */
function StepHeader({ number, title, hint }: { number: string; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-4">
      <span className="display flex h-12 w-12 shrink-0 items-center justify-center rounded-none bg-crimson text-[20px] text-white">
        {number}
      </span>
      <div>
        <h2 className="display text-[28px] text-ink">{title}</h2>
        <p className="mt-1 max-w-[46ch] text-sm leading-relaxed text-muted">{hint}</p>
      </div>
    </div>
  );
}

/** The small sharp marker that replaces the emoji on every card. */
function Marker({ active }: { active: boolean }) {
  return <span aria-hidden className={`inline-block h-2.5 w-2.5 ${active ? "bg-crimson" : "bg-charcoal"}`} />;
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
    <>
      <PageHero
        eyebrow="New pact"
        above={
          <Link href="/" className="text-sm font-medium text-body-invert transition-colors hover:text-white">
            ← Back
          </Link>
        }
        title="Pick a rhythm"
        body="Everyone in a pact deposits the same amount. The rhythm sets the amount, the join window and how long your money stays in."
      />

      <section className="bg-alabaster">
        <div className="mx-auto w-full max-w-[1000px] px-6 py-12 sm:px-8 lg:py-16">
          <div className="flex flex-col gap-6">
            <StepHeader
              number="01"
              title="Choose a rhythm"
              hint="Tap a card. You can still back out before you sign."
            />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {templates.map((template) => {
                const active = selected?.id === template.id;
                return (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => setSelected(template)}
                    aria-pressed={active}
                    className={`flex flex-col rounded-2xl border bg-white p-6 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson ${
                      active
                        ? "border-hairline outline outline-2 outline-crimson"
                        : "border-hairline hover:border-muted-quiet"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <Marker active={active} />
                      {active ? <StatusBadge tone="positive">Selected</StatusBadge> : null}
                    </div>
                    <h3 className="display mt-5 text-[26px] text-ink">{template.name}</h3>
                    <Money size="xl" className="mt-2">
                      {formatUsdc(template.minDepositBase)}
                    </Money>
                    <p className="mt-4 text-sm leading-relaxed text-body-soft">{template.blurb}</p>
                    <p className="mt-2 text-xs leading-relaxed text-muted">{template.example}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* The wallet warning comes before the rules, so it never appears as a
              surprise when the create button turns out to be disabled. */}
          <div className="mt-8 max-w-[560px] flex flex-col gap-4">
            <WalletGate />
            <SolDripCard />
          </div>

          {selected ? (
            <div className="mt-14 flex flex-col gap-6">
              <StepHeader number="02" title="Check the rules" hint="Plain words, no fine print." />
              <Card pad="lg">
                <Eyebrow>What you are agreeing to</Eyebrow>
                <p className="mt-3 text-base leading-relaxed text-body">
                  You deposit{" "}
                  <strong className="font-semibold tabular-nums text-ink">{formatUsdc(selected.minDepositBase)}</strong>{" "}
                  and your friends add the same. Everyone has {windowLabel(selected.joinWindowSecs)} to join and deposit.
                </p>
                <p className="mt-3 text-base leading-relaxed text-body">
                  The money stays in for {windowLabel(selected.termSecs)} after the start date. You keep every dollar you
                  put in, always.
                </p>
                <ul className="mt-5 space-y-2 border-t border-hairline pt-5 text-sm leading-relaxed text-body-soft">
                  <li>Leave early and you lose the interest you earned so far. It goes to the people who stayed.</li>
                  <li>
                    If at least {completionPercent(selected.completionBps)}% of the group makes it to the end, everyone
                    who stayed splits a group bonus.
                  </li>
                  <li>If you hit real hardship, the group can vote to let you out with your interest intact.</li>
                </ul>
                <p className="mt-5 text-xs text-muted">
                  {selected.name} · {selected.maxMembers} people max · one hardship pass
                </p>
              </Card>

              <div className="max-w-[420px]">
                <Button onClick={() => void handleCreate()} disabled={!address || busy} loading={busy}>
                  {busy ? "Confirming…" : "Create the pact"}
                </Button>
                {!address ? (
                  <p className="mt-2 text-center text-xs text-muted">
                    A wallet signs this step — connect one above to continue.
                  </p>
                ) : null}
                <TxState status={status} />
              </div>
            </div>
          ) : null}
        </div>
      </section>
    </>
  );
}
