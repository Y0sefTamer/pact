"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { WalletBar } from "@/components/wallet-bar";
import { Button, Card } from "@/components/ui";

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
    <div className="flex flex-col gap-5 pt-6">
      <div>
        <h1 className="text-3xl font-semibold leading-tight tracking-tight">
          Save together.
          <br />
          Keep every dollar you put in.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-stone-600">
          A pact is a small group saving toward the same date. If you stay to the end you keep your money and
          the interest. Leave early and you still get every dollar back — you just give up the interest.
        </p>
      </div>

      <WalletBar />

      <div className="grid gap-3">
        <Link
          href="/new"
          className="inline-flex w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-4 text-base font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          Start a pact
        </Link>
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              setError(null);
            }}
            placeholder="Paste a pact link"
            className="min-w-0 flex-1 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-stone-300 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            aria-label="Pact code"
          />
          <Button variant="secondary" size="sm" onClick={openPact}>
            Open
          </Button>
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
      </div>

      <Card>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">How it works</h2>
        <ol className="mt-3 space-y-3 text-sm leading-relaxed text-stone-700">
          <li>
            <span className="font-semibold text-stone-900">1. Pick a rhythm.</span> A trip, a milestone, or a
            30-day streak. Everyone adds the same amount before the start date.
          </li>
          <li>
            <span className="font-semibold text-stone-900">2. Let it sit.</span> Your money earns interest until
            the end date, and your principal is never at risk.
          </li>
          <li>
            <span className="font-semibold text-stone-900">3. Finish together.</span> If most of the group makes
            it, a group bonus is split between everyone who stayed.
          </li>
        </ol>
      </Card>

      <p className="text-center text-xs leading-relaxed text-stone-500">
        Test money on Solana devnet. Interest comes from a mock yield source, not a real lender.
      </p>
    </div>
  );
}
