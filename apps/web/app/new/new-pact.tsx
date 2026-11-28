"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPact, programMint } from "@/lib/pact/actions";
import { createRpc } from "@/lib/pact/read";
import { humanizeError } from "@/lib/pact/errors";
import { formatUsdc } from "@/lib/pact/format";
import { TEMPLATES, visibleTemplates, type TemplatePreset } from "@/lib/pact/templates";
import { useWallet } from "@/lib/solana/wallet";
import { Button, Card, SectionTitle, StatusBanner, type Status } from "@/components/ui";

export function NewPact({ showDemo }: { showDemo: boolean }) {
  const router = useRouter();
  const { address, signer } = useWallet();
  const [selected, setSelected] = useState<TemplatePreset | null>(null);
  const [status, setStatus] = useState<Status>(null);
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
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/" className="text-sm font-medium text-muted hover:text-ink">
          ← Back
        </Link>
        <p className="eyebrow mt-4 text-[11px] text-crimson">New pact</p>
        <h1 className="display mt-2 text-[30px] text-ink">Pick a rhythm</h1>
        <p className="mt-2 text-sm leading-relaxed text-body-soft">
          Everyone in a pact deposits the same amount. You can change it after you pick a rhythm.
        </p>
      </div>

      <div className="grid gap-3">
        {templates.map((template) => {
          const active = selected?.id === template.id;
          return (
            <button
              key={template.id}
              type="button"
              onClick={() => setSelected(template)}
              aria-pressed={active}
              className={`rounded-xl border p-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson ${
                active ? "border-crimson bg-alabaster" : "border-hairline bg-white hover:border-muted-quiet"
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-base font-semibold text-ink">
                  {template.emoji} {template.name}
                </span>
                <span className="figure text-xl text-ink">{formatUsdc(template.minDepositBase)}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-body-soft">{template.blurb}</p>
              <p className="mt-2 text-xs text-muted">{template.example}</p>
              {active ? <p className="eyebrow mt-2 text-[10px] text-crimson">Selected</p> : null}
            </button>
          );
        })}
      </div>

      {selected ? (
        <Card>
          <SectionTitle hint="one clear next step">Ready?</SectionTitle>
          <p className="text-sm leading-relaxed text-body-soft">
            You&apos;ll deposit {formatUsdc(selected.minDepositBase)} first. Friends have{" "}
            {Math.round(selected.joinWindowSecs / 86_400) >= 1
              ? `${Math.round(selected.joinWindowSecs / 86_400)} day${selected.joinWindowSecs >= 172_800 ? "s" : ""}`
              : `${selected.joinWindowSecs} seconds`}{" "}
            to join and deposit theirs.
          </p>
        </Card>
      ) : null}

      {!address ? (
        <p className="rounded-xl border border-hairline bg-white px-4 py-3 text-sm font-medium text-body">
          Sign in above to create the pact.
        </p>
      ) : null}

      <Button onClick={() => void handleCreate()} disabled={!selected || !address || busy} loading={busy}>
        {busy ? "Creating…" : "Create the pact"}
      </Button>
      <StatusBanner status={status} />
    </div>
  );
}
