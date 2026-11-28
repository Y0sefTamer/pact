"use client";

// Recap fixtures: a group that finished together and one that missed the line.
// Same component the real `/recap/[pact]` page renders, so the fixtures are the
// page — no names and no waiver reasons in either.

import { RecapView, type RecapData } from "@/components/recap";
import { Eyebrow } from "@/components/ui";

const DAY = 86_400;
const END = 1_800_000_000;

const FINISHED: RecapData = {
  finished: 5,
  total: 5,
  startTs: END - 30 * DAY,
  termEnd: END,
  totalSaved: 250_000_000n,
  interest: 8_642_000n,
  bonus: 1_204_000n,
  bonusUnlocked: true,
  longestHeldDays: 30,
  supported: 2,
};

const MISSED: RecapData = {
  finished: 3,
  total: 5,
  startTs: END - 30 * DAY,
  termEnd: END,
  totalSaved: 150_000_000n,
  interest: 4_120_000n,
  bonus: 0n,
  bonusUnlocked: false,
  longestHeldDays: 30,
  supported: 0,
};

export function RecapFixtures() {
  return (
    <div className="flex flex-col gap-12">
      <div>
        <Eyebrow tone="brand">Everyone finished · Group Bonus paid</Eyebrow>
        <div className="mt-3 overflow-hidden rounded-2xl border border-hairline">
          <RecapView data={FINISHED} />
        </div>
      </div>
      <div>
        <Eyebrow tone="brand">Three of five · no Group Bonus</Eyebrow>
        <div className="mt-3 overflow-hidden rounded-2xl border border-hairline">
          <RecapView data={MISSED} />
        </div>
      </div>
      <p className="text-xs text-muted">
        The shareable image lives at <code className="text-ink">/recap/&lt;pact&gt;</code> as its{" "}
        <code className="text-ink">og:image</code>: obsidian ground, crimson accent, Oswald figures, the same numbers. No
        member names and no waiver reasons.
      </p>
    </div>
  );
}
