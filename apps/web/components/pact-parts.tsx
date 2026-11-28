"use client";

// Presentational pieces of the invite / join / fund flow, split out so `/design`
// can show them with fixture data and the pact screen keeps the real data.
// No fetching, no wallet, no transaction logic lives here.

import type { ReactNode } from "react";
import { Countdown } from "./countdown";
import { Eyebrow, Money, ProgressBar, StatusBadge } from "./ui";
import { formatDate, formatUsdc } from "@/lib/pact/format";

export type InviteMember = {
  /** Stable key (the member address). */
  key: string;
  you: boolean;
  /** 0 joined, 1 funded, 2 exited, 3 waived, 4 claimed. */
  status: number;
};

export const MEMBER_STATUS: Record<number, { label: string; tone: "neutral" | "positive" | "alert" }> = {
  0: { label: "Hasn't deposited", tone: "neutral" },
  1: { label: "Deposited", tone: "positive" },
  2: { label: "Left early", tone: "alert" },
  3: { label: "Waived", tone: "neutral" },
  4: { label: "Paid out", tone: "positive" },
};

/** The obsidian invite band: name, the money figure, countdown, progress, rules. */
export function PactHero({
  name,
  each,
  memberCount,
  maxMembers,
  startTs,
  termEnd,
  status,
  fundedCount,
  minMembers,
  aside,
}: {
  name: string;
  each: bigint;
  memberCount: number;
  maxMembers: number;
  startTs: number;
  termEnd: number;
  status: "open" | "active" | "matured";
  fundedCount: number;
  minMembers: number;
  aside?: ReactNode;
}) {
  const phase = status === "matured" ? "Matured" : status === "active" ? "Running" : "Joining";
  const progress = minMembers > 0 ? Math.round((fundedCount / minMembers) * 100) : 0;

  return (
    <section className="relative overflow-hidden bg-ink">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[220px] -top-[160px] h-[720px] w-[720px] rounded-full border border-charcoal"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-[60px] top-5 h-[420px] w-[420px] rounded-full border border-charcoal"
      />
      <div className="relative mx-auto w-full max-w-[1000px] px-6 pb-14 pt-10 sm:px-8 lg:pb-20 lg:pt-16">
        <div className="grid items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          <div>
            <Eyebrow tone="dark" className="flex items-center gap-2.5">
              <span aria-hidden className="inline-block h-2.5 w-2.5 bg-crimson" />
              {phase} · {memberCount} of {maxMembers} joined
            </Eyebrow>
            <h1 className="display mt-5 text-[clamp(40px,6vw,72px)] text-white">{name}</h1>
            <div className="mt-5 flex items-end gap-3">
              <Money size="hero" tone="dark">
                {formatUsdc(each)}
              </Money>
              <span className="pb-2 text-sm text-muted-quiet">each</span>
            </div>

            <div className="mt-6 grid max-w-[420px] grid-cols-2 gap-4 border-t border-charcoal pt-4">
              <div>
                <Eyebrow tone="dark">{status === "open" ? "Starts in" : "Started"}</Eyebrow>
                <p className="figure mt-1 text-[18px] text-white">
                  {status === "open" ? <Countdown to={startTs} /> : formatDate(startTs)}
                </p>
              </div>
              <div>
                <Eyebrow tone="dark">Goal date</Eyebrow>
                <p className="figure mt-1 text-[18px] text-white">{formatDate(termEnd)}</p>
              </div>
            </div>

            {status === "open" ? (
              <div className="mt-6 max-w-[420px]">
                <ProgressBar percent={progress} tone="dark" label="Deposits in" />
                <p className="mt-2 text-xs tabular-nums text-muted-quiet">
                  {fundedCount} of {minMembers} deposits needed to start
                </p>
              </div>
            ) : null}

            <p className="mt-6 max-w-[46ch] text-sm leading-relaxed text-body-invert">
              Keep every dollar you put in. Leave early and you give up only the interest you earned.
            </p>
          </div>
          {aside ? <div className="min-w-0">{aside}</div> : null}
        </div>
      </div>
    </section>
  );
}

/** One member: monochrome circle, a name, a status badge. */
export function MemberRow({ index, member, action }: { index: number; member: InviteMember; action?: ReactNode }) {
  const status = MEMBER_STATUS[member.status] ?? MEMBER_STATUS[0];
  return (
    <li className="flex items-center gap-3 py-3">
      <span
        aria-hidden
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-bold tabular-nums ${
          member.you ? "border-crimson bg-white text-crimson" : "border-hairline bg-alabaster text-muted"
        }`}
      >
        {String(index).padStart(2, "0")}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
        Member {index}
        {member.you ? <span className="font-normal text-muted"> (you)</span> : null}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
        {action}
      </span>
    </li>
  );
}

/** Transfer → Confirm → Counted. `current` is 1-based. */
export function FundSteps({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Transfer", "Confirm", "Counted"];
  return (
    <ol className="flex items-start gap-2">
      {steps.map((label, index) => {
        const step = index + 1;
        const done = step < current;
        const active = step === current;
        return (
          <li key={label} className="flex flex-1 flex-col items-center gap-2">
            <span
              className={`display flex h-7 w-7 items-center justify-center rounded-none border text-[12px] ${
                active
                  ? "border-crimson bg-crimson text-white"
                  : done
                    ? "border-yield bg-white text-yield-deep"
                    : "border-hairline bg-white text-muted"
              }`}
            >
              {done ? "✓" : String(step).padStart(2, "0")}
            </span>
            <span className={`eyebrow text-[10px] ${active ? "text-ink" : "text-muted"}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
