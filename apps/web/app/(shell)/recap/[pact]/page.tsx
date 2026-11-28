import Link from "next/link";
import { Suspense } from "react";
import type { Address } from "@solana/kit";
import { createRpc, loadPact } from "@/lib/pact/read";
import { RPC_URL } from "@/lib/pact/config";
import { formatDate, formatUsdc } from "@/lib/pact/format";
import { PageHero } from "@/components/page-hero";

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
    <>
      <PageHero
        eyebrow="Group savings recap"
        title={
          <>
            {completed} of {members.length} finished together
          </>
        }
        body={
          <>
            {formatDate(state.startTs)} → {formatDate(state.termEnd)}
          </>
        }
      />

      <section className="bg-alabaster">
        <div className="mx-auto w-full max-w-[1000px] px-6 py-12 sm:px-8 lg:py-16">
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                { label: "Deposited together", value: formatUsdc(totalSaved) },
                { label: "Interest earned", value: formatUsdc(interest, { precise: true }) },
                { label: "Group Bonus", value: formatUsdc(bonus, { precise: true }) },
                { label: "Longest held", value: `${Math.floor(longestHeld / 86_400)} days` },
              ].map((item) => (
                <div key={item.label} className="rounded-2xl border border-hairline bg-white p-5">
                  <div className="eyebrow text-[11px] text-muted">{item.label}</div>
                  <div className="figure mt-3 text-[26px] tabular-nums text-ink">{item.value}</div>
                </div>
              ))}
            </div>

            {supported > 0 ? (
              <p className="flex items-center gap-3 rounded-2xl border border-hairline bg-white px-5 py-4 text-sm text-body">
                <span aria-hidden className="inline-block h-2 w-2 shrink-0 bg-crimson" />
                {supported} {supported === 1 ? "member was" : "members were"} supported by the group.
              </p>
            ) : null}

            <p className="max-w-[60ch] text-base leading-relaxed text-body-soft">
              Everyone kept every dollar they put in. Members who left early gave up only their interest, and the
              people who stayed split it.
            </p>

            <div className="max-w-[420px]">
              <Link
                href="/new"
                className="inline-flex w-full items-center justify-center rounded-xl bg-crimson px-5 py-4 text-base font-semibold text-white transition-colors hover:bg-crimson/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
              >
                Start your own pact
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
