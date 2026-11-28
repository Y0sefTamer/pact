import Link from "next/link";
import { Suspense } from "react";
import type { Address } from "@solana/kit";
import { createRpc, loadPact } from "@/lib/pact/read";
import { RPC_URL } from "@/lib/pact/config";
import { formatDate, formatUsdc } from "@/lib/pact/format";

const OPEN = 0;
const EXITED = 2;

export default function RecapPage({ params }: PageProps<"/recap/[pact]">) {
  return (
    <Suspense fallback={<p className="mt-10 text-center text-sm text-stone-500">Loading the recap…</p>}>
      <Recap params={params} />
    </Suspense>
  );
}

async function Recap({ params }: Pick<PageProps<"/recap/[pact]">, "params">) {
  const { pact } = await params;
  const snapshot = await loadPact(createRpc(RPC_URL), pact as Address, null).catch(() => null);

  if (!snapshot) {
    return (
      <div className="mt-10 space-y-3 text-center">
        <p className="text-sm text-stone-600">We couldn&apos;t find that pact.</p>
        <Link href="/" className="text-sm text-stone-500 underline">
          Back home
        </Link>
      </div>
    );
  }

  const { members, pact: state } = snapshot;
  const completed = members.filter((member) => member.status !== EXITED && member.status !== OPEN).length;
  const totalSaved = members.reduce((sum, member) => sum + member.principal, 0n);
  const interest = members.reduce((sum, member) => sum + member.interest, 0n);
  const bonus = state.completionMet ? state.completionPool : 0n;
  const longestHeld = members.reduce((longest, member) => {
    const held = Math.max(0, state.termEnd - member.joinedAt);
    return Math.max(longest, held);
  }, 0);
  const supported = state.waivedCount;

  return (
    <div className="flex flex-col gap-4 pt-4">
      <div>
        <p className="text-sm text-stone-500">Group savings recap</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">
          {completed} of {members.length} finished together
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {formatDate(state.startTs)} → {formatDate(state.termEnd)}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {[
          { label: "Saved together", value: formatUsdc(totalSaved) },
          { label: "Interest earned", value: formatUsdc(interest, { precise: true }) },
          { label: "Group bonus", value: formatUsdc(bonus, { precise: true }) },
          { label: "Longest held", value: `${Math.floor(longestHeld / 86_400)} days` },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-stone-200/70">
            <div className="text-xs font-medium uppercase tracking-wide text-stone-500">{item.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{item.value}</div>
          </div>
        ))}
      </div>

      {supported > 0 ? (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          {supported} {supported === 1 ? "member was" : "members were"} supported by the group.
        </p>
      ) : null}

      <p className="text-sm leading-relaxed text-stone-600">
        Everyone kept every dollar they put in. Members who left early gave up only their interest, and the
        people who stayed split it.
      </p>

      <Link
        href="/new"
        className="inline-flex w-full items-center justify-center rounded-2xl bg-emerald-600 px-5 py-4 text-base font-semibold text-white hover:bg-emerald-700"
      >
        Start your own pact
      </Link>
    </div>
  );
}
