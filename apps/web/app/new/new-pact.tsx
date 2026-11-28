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
import { Button, Card, StatusBanner, type Status } from "@/components/ui";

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
    <div className="flex flex-col gap-4 pt-4">
      <div>
        <Link href="/" className="text-sm text-stone-500 hover:text-stone-800">
          ← Back
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Pick a rhythm</h1>
        <p className="mt-1 text-sm text-stone-600">
          Each pact locks the same amount for everyone. You can change the amount after you pick.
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
              className={`rounded-3xl bg-white p-4 text-left shadow-sm ring-1 transition ${
                active ? "ring-2 ring-emerald-600" : "ring-stone-200 hover:ring-stone-300"
              }`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-base font-semibold text-stone-900">
                  {template.emoji} {template.name}
                </span>
                <span className="text-sm font-medium text-stone-500">{formatUsdc(template.minDepositBase)}</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-stone-600">{template.blurb}</p>
              <p className="mt-2 text-xs text-stone-400">{template.example}</p>
            </button>
          );
        })}
      </div>

      {selected ? (
        <Card>
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Ready?</h2>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">
            You&apos;ll add {formatUsdc(selected.minDepositBase)} first. Friends have{" "}
            {Math.round(selected.joinWindowSecs / 86_400) >= 1
              ? `${Math.round(selected.joinWindowSecs / 86_400)} day${selected.joinWindowSecs >= 172_800 ? "s" : ""}`
              : `${selected.joinWindowSecs} seconds`}{" "}
            to join and add theirs.
          </p>
        </Card>
      ) : null}

      {!address ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          Connect a wallet above to create the pact.
        </p>
      ) : null}

      <Button onClick={() => void handleCreate()} disabled={!selected || !address || busy} loading={busy}>
        {busy ? "Creating…" : "Create the pact"}
      </Button>
      <StatusBanner status={status} />
    </div>
  );
}
