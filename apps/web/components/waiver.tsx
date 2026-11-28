"use client";

// The hardship flow, presentational only: the request form, the voter card and
// the three status states. `/design` renders every state from fixtures.
//
// The voter card is one of the two dark surfaces (AGENTS 4.8) because it is a
// money decision: it names the exact Group Bonus cost to *this* viewer and says
// plainly that every stayer pays the same, not only the people who vote.

import { useNow } from "@/lib/use-clock";
import { formatDuration, formatUsdc, shortAddress } from "@/lib/pact/format";
import { WAIVER_REASONS } from "@/lib/pact/reasons";
import { Button, Card, Eyebrow, ProgressBar, StatusBadge } from "./ui";

/** Exact to the base unit: six decimals are the token's own precision. */
const exact = (value: bigint) => formatUsdc(value, { precise: true });

// ---------------------------------------------------------------------------
// Request

export function WaiverRequestForm({
  reason,
  onReason,
  note,
  onNote,
  onSubmit,
  busy,
}: {
  /** null until the member picks a tag; submitting without one is not allowed. */
  reason: number | null;
  onReason: (index: number) => void;
  note: string;
  onNote: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
}) {
  return (
    <div className="rounded-2xl border border-hairline bg-alabaster p-5">
      <Eyebrow tone="brand">Ask the group for help</Eyebrow>
      <h3 className="display mt-2 text-[26px] text-ink">What&apos;s making this hard?</h3>
      <p className="mt-2 text-sm leading-relaxed text-body-soft">
        Pick one word for it. The group votes on whether you can leave with your interest — they don&apos;t need the
        story.
      </p>

      <div role="radiogroup" aria-label="Reason" className="mt-4 flex flex-wrap gap-2">
        {WAIVER_REASONS.map((label, index) => {
          const selected = reason === index;
          return (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onReason(index)}
              className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson ${
                selected
                  ? "border-crimson bg-alert-tint text-crimson"
                  : "border-hairline bg-white text-body hover:border-muted-quiet"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <label htmlFor="waiver-note" className="mt-5 block text-sm font-semibold text-ink">
        Private note <span className="font-normal text-muted">(optional)</span>
      </label>
      <textarea
        id="waiver-note"
        value={note}
        rows={3}
        maxLength={240}
        onChange={(event) => onNote(event.target.value)}
        placeholder="Anything you want the group to know."
        className="mt-2 w-full resize-none rounded-xl border border-hairline bg-white px-3 py-2 text-sm text-ink placeholder:text-muted-quiet focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
      />
      <p className="mt-2 text-xs leading-relaxed text-muted">
        Only people in this pact can read the note. It never goes on-chain and it doesn&apos;t change the vote.
      </p>

      <Button className="mt-4" onClick={onSubmit} loading={busy} disabled={busy || reason === null}>
        {busy ? "Asking the group…" : reason === null ? "Pick a reason first" : "Ask the group"}
      </Button>
      <p className="mt-2 text-xs leading-relaxed text-muted">
        The group votes. If enough support you, you leave with your interest and the cost is shared by everyone who
        stays.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The voter card

export function WaiverVoterCard({
  name,
  reason,
  interest,
  costToViewer,
  quorumPercent,
  progressPercent,
  votedByViewer,
  expiresAt,
  busy,
  onSupport,
  onNotNow,
  now: pinnedNow,
}: {
  /** Profile name, or a short address when the member has not set one. */
  name: string;
  reason: string;
  /** What the requester has earned so far — the money the group is being asked to let go of. */
  interest: bigint;
  /** The viewer's own Group Bonus cost if this passes. */
  costToViewer: bigint;
  /** 60 in "60% needed". */
  quorumPercent: number;
  /** 45 in "45% so far". */
  progressPercent: number;
  votedByViewer: boolean;
  expiresAt?: number | null;
  busy: boolean;
  onSupport: () => void;
  onNotNow: () => void;
  now?: number | null;
}) {
  const live = useNow(1_000);
  const now = pinnedNow !== undefined ? pinnedNow : live;
  const left = expiresAt && now !== null ? Math.max(0, expiresAt - now) : null;

  return (
    <Card tone="dark" pad="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow tone="dark">Someone needs to leave early</Eyebrow>
        <StatusBadge on="dark" tone="alert">
          {reason}
        </StatusBadge>
      </div>

      <h3 className="display mt-3 break-words text-[28px] text-white">{name} asked the group for help.</h3>

      <dl className="mt-5 divide-y divide-charcoal border-y border-charcoal">
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-sm text-body-invert">Their interest so far</dt>
          <dd className="figure shrink-0 text-[20px] tabular-nums text-white">{exact(interest)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-3">
          <dt className="text-sm text-body-invert">Your Group Bonus drops by</dt>
          <dd className="figure shrink-0 text-[20px] tabular-nums text-yield-bright">{exact(costToViewer)}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <ProgressBar percent={progressPercent} tone="dark" label="Support so far" />
        <p className="mt-2 text-sm tabular-nums text-body-invert">
          {quorumPercent}% needed, {progressPercent}% so far
        </p>
        {left !== null ? (
          <p className="mt-1 text-xs tabular-nums text-muted-quiet">
            {left === 0 ? "The vote has closed." : `${formatDuration(left)} left to vote.`}
          </p>
        ) : null}
      </div>

      <p className="mt-4 rounded-xl border border-charcoal bg-charcoal px-4 py-3 text-sm leading-relaxed text-body-invert">
        This cost lands on everyone who stays — not only the people who vote. &ldquo;Not now&rdquo; sends nothing.
      </p>

      {votedByViewer ? (
        <div className="mt-4 flex items-center gap-3">
          <StatusBadge on="dark" tone="positive">
            You supported
          </StatusBadge>
          <span className="text-sm text-body-invert">Your support is counted.</span>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
          <Button variant="support-dark" onClick={onSupport} loading={busy} disabled={busy}>
            Support
          </Button>
          <Button variant="secondary-dark" onClick={onNotNow} disabled={busy}>
            Not now
          </Button>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// The three status states, as the requester sees them

export type WaiverState = "pending" | "passed" | "expired";

const STATE_COPY: Record<WaiverState, { badge: string; tone: "neutral" | "positive" | "alert"; title: string }> = {
  pending: { badge: "Waiting on the group", tone: "neutral", title: "Your ask is with the group." },
  passed: { badge: "Passed", tone: "positive", title: "The group supported you." },
  expired: { badge: "Expired", tone: "alert", title: "The vote closed without enough support." },
};

export function WaiverStatusCard({
  state,
  reason,
  quorumPercent,
  progressPercent,
  interest,
  now: pinnedNow,
  expiresAt,
}: {
  state: WaiverState;
  reason: string;
  quorumPercent: number;
  progressPercent: number;
  interest: bigint;
  now?: number | null;
  expiresAt?: number | null;
}) {
  const live = useNow(1_000);
  const now = pinnedNow !== undefined ? pinnedNow : live;
  const left = state === "pending" && expiresAt && now !== null ? Math.max(0, expiresAt - now) : null;
  const copy = STATE_COPY[state];

  return (
    <Card pad="lg">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Eyebrow>Your request</Eyebrow>
        <StatusBadge tone={copy.tone}>{copy.badge}</StatusBadge>
      </div>

      <h3 className="display mt-2 text-[24px] text-ink">{copy.title}</h3>

      {state === "pending" ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-body-soft">
            You asked to leave for <strong className="font-semibold text-ink">{reason}</strong>. Your deposit and
            your {exact(interest)} of interest stay yours while you wait.
          </p>
          <div className="mt-4">
            <ProgressBar percent={progressPercent} label="Support so far" />
            <p className="mt-2 text-sm tabular-nums text-body">
              {quorumPercent}% needed, {progressPercent}% so far
            </p>
            {left !== null ? (
              <p className="mt-1 text-xs tabular-nums text-muted">
                {left === 0 ? "The vote has closed." : `${formatDuration(left)} left to vote.`}
              </p>
            ) : null}
          </div>
        </>
      ) : null}

      {state === "passed" ? (
        <p className="mt-2 text-sm leading-relaxed text-body-soft">
          You left with your deposit and your <strong className="font-semibold text-ink">{exact(interest)}</strong> of
          interest. The rest of the group shares the cost.
        </p>
      ) : null}

      {state === "expired" ? (
        <p className="mt-2 text-sm leading-relaxed text-body-soft">
          Not enough people voted before the window closed, so nothing changed. Your deposit and your{" "}
          <strong className="font-semibold text-ink">{exact(interest)}</strong> of interest are still yours.
        </p>
      ) : null}
    </Card>
  );
}

/** Resolve the requester's display name the same way every screen does. */
export const waiverName = (name: string | undefined, owner: string) => name?.trim() || shortAddress(owner, 4);
