"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { WalletBar } from "@/components/wallet-bar";
import { Button } from "@/components/ui";

export function Landing() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openPact() {
    const value = code.trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) {
      setError("That doesn't look like a pact link. Paste the code your friend sent you.");
      return;
    }
    router.push(`/pact/${value}`);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Hero: the one high-stakes moment on the landing page. */}
      <section className="rounded-2xl border border-charcoal bg-ink p-6 text-white">
        <div className="flex items-center gap-2">
          <span aria-hidden className="h-2 w-2 bg-crimson" />
          <p className="eyebrow text-[11px] text-muted-quiet">Group savings · devnet</p>
        </div>
        <h1 className="display mt-4 text-[38px]">
          Save together.
          <br />
          Keep every dollar.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-body-invert">
          A pact is a small group depositing toward the same date. Stay to the end and you keep every dollar plus
          the interest. Leave early and you still get every dollar back — you only give up the interest.
        </p>
        <Link
          href="/new"
          className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-crimson px-5 py-4 text-base font-semibold text-white transition-colors hover:bg-crimson/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
        >
          Start a pact
        </Link>
      </section>

      <WalletBar />

      <div className="flex gap-2">
        <input
          value={code}
          onChange={(event) => {
            setCode(event.target.value);
            setError(null);
          }}
          placeholder="Paste a pact link"
          className="min-w-0 flex-1 rounded-xl border border-hairline bg-white px-4 py-3 text-sm text-ink placeholder:text-muted-quiet focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
          aria-label="Pact code"
        />
        <Button variant="secondary" size="sm" onClick={openPact}>
          Open
        </Button>
      </div>
      {error ? <p className="-mt-2 text-sm font-medium text-crimson">{error}</p> : null}

      <section className="rounded-2xl border border-hairline bg-white p-5">
        <h2 className="eyebrow text-muted">How it works</h2>
        <ol className="mt-4 space-y-4 text-sm leading-relaxed text-body-soft">
          <li className="flex gap-3">
            <span className="display flex h-7 w-7 shrink-0 items-center justify-center rounded-none bg-crimson text-[13px] text-white">
              1
            </span>
            <span>
              <strong className="font-semibold text-ink">Pick a rhythm.</strong> A trip, a milestone, or a 30-day
              streak. Everyone deposits the same amount before the start date.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="display flex h-7 w-7 shrink-0 items-center justify-center rounded-none bg-crimson text-[13px] text-white">
              2
            </span>
            <span>
              <strong className="font-semibold text-ink">Let it sit.</strong> Your deposit earns interest until the
              end date. Your deposit is never at risk.
            </span>
          </li>
          <li className="flex gap-3">
            <span className="display flex h-7 w-7 shrink-0 items-center justify-center rounded-none bg-crimson text-[13px] text-white">
              3
            </span>
            <span>
              <strong className="font-semibold text-ink">Finish together.</strong> If most of the group makes it,
              everyone who stayed splits the group bonus.
            </span>
          </li>
        </ol>
      </section>

      <p className="text-center text-xs leading-relaxed text-muted">
        Test money on Solana devnet. Interest comes from a test pool, not a real lender.
      </p>
    </div>
  );
}
