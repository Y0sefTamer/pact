"use client";

// The active-pact dashboard, presentational only: the dark balance card, the
// time bar and the members list. Every prop is a fixture-friendly value, and
// `now` can be pinned so `/design` renders a stable state.
//
// Copy rules: Deposit / Interest / Group Bonus, never bps or indices. The
// interest figure eases between two real on-chain readings; it never shows a
// number the member has not actually accrued.

import { useEffect, useRef, useState } from "react";
import { useNow } from "@/lib/use-clock";
import { formatDate, formatDuration, formatUsdc, shortAddress } from "@/lib/pact/format";
import { MEMBER_STATUS, type InviteMember } from "./pact-parts";
import { Button, Card, Eyebrow, Money, ProgressBar, StatusBadge } from "./ui";

export type DashStatus = "open" | "active" | "matured";

/** Eases between two real readings. Reduced motion jumps straight to the value. */
function useEasedValue(target: number, duration = 600) {
  const [shown, setShown] = useState(target);
  const shownRef = useRef(target);

  useEffect(() => {
    const from = shownRef.current;
    if (from === target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      const jump = requestAnimationFrame(() => {
        shownRef.current = target;
        setShown(target);
      });
      return () => cancelAnimationFrame(jump);
    }
    let frame = 0;
    const start = performance.now();
    const step = (time: number) => {
      const progress = Math.min(1, (time - start) / duration);
      const next = from + (target - from) * progress;
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return shown;
}

/** Emerald interest, tabular so the digits never reflow the row. */
function InterestFigure({ value }: { value: bigint }) {
  const shown = useEasedValue(Number(value));
  return (
    <Money size="xl" tone="dark" positive className="mt-1.5">
      {formatUsdc(Math.round(shown))}
    </Money>
  );
}

function progressOf(startTs: number, termEnd: number, now: number | null) {
  if (now === null) return 0;
  const total = Math.max(1, termEnd - startTs);
  const elapsed = Math.min(total, Math.max(0, now - startTs));
  return Math.round((elapsed / total) * 100);
}

/** Crimson time bar: "Day 19 of 30" while running, a countdown before the start. */
function TimeBar({
  status,
  startTs,
  termEnd,
  now,
}: {
  status: DashStatus;
  startTs: number;
  termEnd: number;
  now: number | null;
}) {
  const days = Math.max(1, Math.round((termEnd - startTs) / 86_400));
  const elapsed = now === null ? 0 : Math.max(0, Math.min(termEnd, now) - startTs);
  const day = Math.min(days, Math.floor(elapsed / 86_400) + 1);
  const remaining = now === null ? null : Math.max(0, termEnd - now);
  const startsIn = now === null ? null : Math.max(0, startTs - now);

  const label =
    status === "open" ? "Not started yet" : status === "matured" ? "Finished" : `Day ${day} of ${days}`;
  const aside =
    status === "open"
      ? startsIn === null
        ? "…"
        : `Starts in ${formatDuration(startsIn)}`
      : status === "matured"
        ? "Settled"
        : remaining === null
          ? "…"
          : `${formatDuration(remaining)} left`;

  return (
    <div className="mt-6 border-t border-charcoal pt-5">
      <div className="flex items-baseline justify-between gap-3">
        <p className="eyebrow text-[11px] text-muted-quiet tabular-nums">{label}</p>
        <p className="text-sm font-semibold tabular-nums text-white">{aside}</p>
      </div>
      <ProgressBar
        percent={status === "open" ? 0 : status === "matured" ? 100 : progressOf(startTs, termEnd, now)}
        tone="dark"
        label="Time in this pact"
        className="mt-2.5"
      />
      <p className="mt-2 text-xs tabular-nums text-muted-quiet">
        {status === "matured" ? `Ended ${formatDate(termEnd)}` : `Everyone's date · ${formatDate(termEnd)}`}
      </p>
    </div>
  );
}

function initialsOf(name: string | undefined, key: string) {
  const source = name?.trim() || shortAddress(key, 2);
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

/**
 * Members: avatar circle, name (profile name, else a short address), status
 * badge. A nudge is offered only to someone who has not deposited, only while
 * the join window is open (AGENTS 4.8).
 */
export function MembersList({
  members,
  tone = "light",
  joinWindowOpen,
  onNudge,
  nudgingKey,
}: {
  members: (InviteMember & { name?: string | null })[];
  tone?: "light" | "dark";
  joinWindowOpen: boolean;
  onNudge?: (key: string) => void;
  nudgingKey?: string | null;
}) {
  return (
    <ul className={tone === "dark" ? "divide-y divide-charcoal" : "divide-y divide-hairline"}>
      {members.map((member) => {
        const status = MEMBER_STATUS[member.status] ?? MEMBER_STATUS[0];
        const name = member.name?.trim();
        const label = name || shortAddress(member.key, 4);
        const canNudge = Boolean(onNudge) && joinWindowOpen && member.status === 0 && !member.you;
        return (
          <li key={member.key} className="flex min-w-0 items-start gap-3 py-3">
            <span
              aria-hidden
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-[12px] font-bold tracking-[0.02em] ${
                tone === "dark"
                  ? member.you
                    ? "border-crimson bg-ink text-white"
                    : "border-charcoal bg-ink text-body-invert"
                  : member.you
                    ? "border-crimson bg-white text-crimson"
                    : "border-hairline bg-alabaster text-muted"
              }`}
            >
              {initialsOf(name, member.key)}
            </span>
            <div className="min-w-0 flex-1">
              <span
                className={`block truncate text-sm font-semibold ${tone === "dark" ? "text-white" : "text-ink"}`}
                title={name || member.key}
              >
                {label}
              </span>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <StatusBadge tone={status.tone} on={tone === "dark" ? "dark" : "light"}>
                  {status.label}
                </StatusBadge>
                {member.you ? (
                  <span className={`text-xs ${tone === "dark" ? "text-muted-quiet" : "text-muted"}`}>That&apos;s you</span>
                ) : null}
                {canNudge ? (
                  <Button
                    variant={tone === "dark" ? "ghost-dark" : "ghost"}
                    size="sm"
                    loading={nudgingKey === member.key}
                    disabled={Boolean(nudgingKey) && nudgingKey !== member.key}
                    onClick={() => onNudge?.(member.key)}
                  >
                    {nudgingKey === member.key ? "Sending…" : "Nudge"}
                  </Button>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The dark hero card: the deposit as the one big Oswald figure, interest
 * ticking in emerald, a crimson time bar, and who is in the pact.
 */
export function PactBalanceCard({
  status,
  deposit,
  interest,
  groupBonus,
  startTs,
  termEnd,
  members,
  joinWindowOpen,
  onNudge,
  nudgingKey,
  now: pinnedNow,
}: {
  status: DashStatus;
  deposit: bigint;
  interest: bigint;
  groupBonus: bigint;
  startTs: number;
  termEnd: number;
  members: (InviteMember & { name?: string | null })[];
  joinWindowOpen: boolean;
  onNudge?: (key: string) => void;
  nudgingKey?: string | null;
  /** Pin the clock for fixtures. Omit for the live one. */
  now?: number | null;
}) {
  const live = useNow(1_000);
  const now = pinnedNow !== undefined ? pinnedNow : live;
  const deposited = members.filter((member) => member.status !== 0).length;

  return (
    <Card tone="dark" pad="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow tone="dark">Your deposit</Eyebrow>
        <StatusBadge on="dark" tone={status === "matured" ? "positive" : "neutral"}>
          {status === "matured" ? "Matured" : status === "active" ? "Active" : "Joining"}
        </StatusBadge>
      </div>

      <Money size="hero" tone="dark" className="mt-2">
        {formatUsdc(deposit)}
      </Money>
      <p className="mt-2 text-sm text-body-invert">Yours to keep, whatever happens.</p>

      <div className="mt-6 grid grid-cols-1 gap-5 border-t border-charcoal pt-5 sm:grid-cols-2">
        <div>
          <Eyebrow tone="dark">Interest so far</Eyebrow>
          <div aria-live="polite">
            <InterestFigure value={interest} />
          </div>
          <p className="mt-1 text-xs text-muted-quiet">Yours if you stay to the end.</p>
        </div>
        <div>
          <Eyebrow tone="dark">Group Bonus if you finish</Eyebrow>
          <Money size="lg" tone="dark" className="mt-1.5">
            {formatUsdc(groupBonus)}
          </Money>
          <p className="mt-1 text-xs text-muted-quiet">Shared when the group finishes together.</p>
        </div>
      </div>

      <TimeBar status={status} startTs={startTs} termEnd={termEnd} now={now} />

      <div className="mt-6 border-t border-charcoal pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="eyebrow text-[11px] text-muted-quiet">Who&apos;s in</p>
          <p className="text-xs tabular-nums text-muted-quiet">
            {deposited} of {members.length} deposited
          </p>
        </div>
        <div className="mt-1">
          <MembersList
            tone="dark"
            members={members}
            joinWindowOpen={joinWindowOpen}
            onNudge={onNudge}
            nudgingKey={nudgingKey}
          />
        </div>
      </div>
    </Card>
  );
}
