import Link from "next/link";
import { Suspense } from "react";
import type { Address } from "@solana/kit";
import { createRpc, loadPact } from "@/lib/pact/read";
import { RPC_URL } from "@/lib/pact/config";
import { RecapView, type RecapData } from "@/components/recap";

const OPEN = 0;
const EXITED = 2;

export default function RecapPage({ params }: PageProps<"/recap/[pact]">) {
  return (
    <Suspense fallback={<p className="mt-10 text-center text-sm text-muted">Loading the recap…</p>}>
      <Recap params={params} />
    </Suspense>
  );
}

async function Recap({ params }: Pick<PageProps<"/recap/[pact]">, "params">) {
  const { pact } = await params;
  const snapshot = await loadPact(createRpc(RPC_URL), pact as Address, null).catch(() => null);

  if (!snapshot) {
    return (
      <section className="bg-alabaster">
        <div className="mx-auto w-full max-w-[1000px] px-6 py-20 text-center sm:px-8">
          <p className="text-base text-body-soft">We couldn&apos;t find that pact.</p>
          <Link href="/" className="mt-3 inline-block text-sm font-medium text-muted underline">
            Back home
          </Link>
        </div>
      </section>
    );
  }

  const { members, pact: state } = snapshot;
  // Waived members count as finished: the group chose to let them out.
  const finished = members.filter((member) => member.status !== EXITED && member.status !== OPEN).length;
  const totalSaved = members.reduce((sum, member) => sum + member.principal, 0n);
  const interest = members.reduce((sum, member) => sum + member.interest, 0n);
  const longestHeld = members.reduce((longest, member) => {
    const held = Math.max(0, state.termEnd - member.joinedAt);
    return Math.max(longest, held);
  }, 0);

  const data: RecapData = {
    finished,
    total: members.length,
    startTs: state.startTs,
    termEnd: state.termEnd,
    totalSaved,
    interest,
    bonus: state.completionMet ? state.completionPool : 0n,
    bonusUnlocked: state.completionMet,
    longestHeldDays: Math.floor(longestHeld / 86_400),
    supported: state.waivedCount,
  };

  return <RecapView data={data} />;
}
