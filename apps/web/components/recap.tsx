// The shareable recap, in the landing's language: obsidian ground, one crimson
// accent, Oswald figures. No names and no waiver reasons by default — only the
// count of people the group supported (AGENTS 4.8).

import Link from "next/link";
import { formatDate, formatUsdc } from "@/lib/pact/format";
import { Card, Eyebrow, ProgressBar } from "./ui";

const CONTAINER = "mx-auto w-full max-w-[1000px] px-6 sm:px-8";

/** Cents for the big figures; six decimals only when the value is under a cent. */
const money = (value: bigint) => (value > 0n && value < 10_000n ? formatUsdc(value, { precise: true }) : formatUsdc(value));

export interface RecapData {
  /** Members who finished: funded, waived or claimed — not the ones who left early. */
  finished: number;
  total: number;
  startTs: number;
  termEnd: number;
  totalSaved: bigint;
  interest: bigint;
  /** The pool that was paid out, or what it would have been. */
  bonus: bigint;
  bonusUnlocked: boolean;
  longestHeldDays: number;
  /** How many members the group let out on a waiver. Never who, never why. */
  supported: number;
}

export function RecapView({ data }: { data: RecapData }) {
  const completion = data.total > 0 ? Math.round((data.finished / data.total) * 100) : 0;

  return (
    <div className="bg-white">
      {/* Hero: the same obsidian band as the landing, with the one figure that matters. */}
      <section className="relative overflow-hidden bg-ink">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-[220px] -top-[160px] h-[720px] w-[720px] rounded-full border border-charcoal"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-[60px] top-5 h-[420px] w-[420px] rounded-full border border-charcoal"
        />

        <div className={`${CONTAINER} relative pb-14 pt-10 lg:pb-20 lg:pt-16`}>
          <div className="grid items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
            <div>
              <Eyebrow tone="dark" className="flex items-center gap-2.5">
                <span aria-hidden className="inline-block h-2.5 w-2.5 bg-crimson" />
                Group savings recap
              </Eyebrow>
              <h1 className="display mt-5 text-[clamp(40px,6vw,72px)] text-white">
                {data.finished} of {data.total} finished together
              </h1>
              <div aria-hidden className="my-7 h-2 w-24 bg-crimson" />
              <p className="max-w-[52ch] text-base leading-relaxed text-body-invert sm:text-[18px]">
                {formatDate(data.startTs)} → {formatDate(data.termEnd)}. Everyone kept every dollar they put in.
                Members who left early gave up only the interest they had earned, and the people who stayed split it.
              </p>
            </div>

            <Card tone="raised" pad="lg">
              <div className="flex items-center justify-between gap-3">
                <Eyebrow tone="dark">Finished together</Eyebrow>
                <span className="eyebrow text-[11px] text-muted-quiet">{completion}% of the group</span>
              </div>
              <p className="figure mt-2 text-[52px] tabular-nums text-white">
                {data.finished}
                <span className="text-muted-quiet"> / {data.total}</span>
              </p>
              <ProgressBar percent={completion} tone="dark" label="Members who finished" className="mt-4" />
              <p className="mt-4 border-t border-charcoal pt-4 text-sm leading-relaxed text-body-invert">
                <span className="font-semibold text-yield-bright">{formatUsdc(data.interest, { precise: true })}</span>{" "}
                of interest earned across the whole group.
              </p>
            </Card>
          </div>
        </div>
      </section>

      {/* The numbers, in the landing's stats band. */}
      <section className="border-b border-hairline bg-white">
        <div className={`${CONTAINER} grid grid-cols-1 gap-8 py-14 sm:grid-cols-2 lg:grid-cols-4 lg:py-[72px]`}>
          {[
            { label: "Total saved", value: money(data.totalSaved) },
            { label: "Interest earned", value: money(data.interest) },
            {
              label: data.bonusUnlocked ? "Group Bonus paid" : "Group Bonus",
              value: money(data.bonus),
            },
            { label: "Longest held", value: `${data.longestHeldDays} days` },
          ].map((stat) => (
            <div key={stat.label}>
              <p className="figure text-[clamp(30px,5vw,44px)] tabular-nums text-ink">{stat.value}</p>
              <p className="mt-2 text-sm leading-normal text-muted">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-alabaster">
        <div className={`${CONTAINER} flex flex-col gap-5 py-12 lg:py-16`}>
          {data.supported > 0 ? (
            <p className="flex items-center gap-3 rounded-2xl border border-hairline bg-white px-5 py-4 text-sm text-body">
              <span aria-hidden className="inline-block h-2 w-2 shrink-0 bg-crimson" />
              {data.supported} {data.supported === 1 ? "member was" : "members were"} supported by the group.
            </p>
          ) : null}

          <p className="max-w-[60ch] text-base leading-relaxed text-body-soft">
            A pact is a small group depositing toward the same date. Stay to the end and you keep every dollar plus
            the interest. Leave early and you still get every dollar back — you only give up the interest.
          </p>
        </div>
      </section>

      {/* Closing CTA, the same crimson band the landing ends on. */}
      <section className="bg-crimson">
        <div className={`${CONTAINER} flex flex-col items-start gap-6 py-14 lg:py-[104px]`}>
          <h2 className="display text-[clamp(40px,6vw,72px)] text-white">Your next pact starts here.</h2>
          <p className="max-w-[46ch] text-base leading-relaxed text-white sm:text-[18px]">
            Pick a goal, pick a date, invite the group. One shared date, everyone keeping every dollar.
          </p>
          <Link
            href="/new"
            className="inline-flex min-h-14 w-full items-center justify-center rounded-xl bg-ink px-8 text-lg font-bold text-white transition-colors hover:bg-charcoal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:w-auto"
          >
            Start your own pact
          </Link>
        </div>
      </section>
    </div>
  );
}
