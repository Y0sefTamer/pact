"use client";

// Fixtures for the active-pact dashboard: the dark balance card in each phase,
// the members list with and without the join-window nudge, the Pact Wall states
// and both leave-early confirmations. Static data only — no wallet, no chain.

import { useState } from "react";
import { LeaveEarlyConfirm } from "@/components/leave-early";
import { PactBalanceCard, MembersList } from "@/components/pact-dashboard";
import { PactWallView } from "@/components/pact-wall";
import { Card, Eyebrow, SectionTitle } from "@/components/ui";

/** A fixed clock so the fixtures read the same on every machine. */
const NOW = 1_800_000_000;
const START = NOW - 19 * 86_400 + 3_600; // 18d 23h in, so the card reads day 19
const END = START + 30 * 86_400;

const MAYA = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const SAM = "9pQmVd3rJk2LzT8xN4hC6bW1yF5sA7eG3uR2kD8nM6tB";
const ADE = "4FhLk9sV2nQ8xT5cR7bY1aW3eG6uJ2mP9dK4vN8zS5tXq";
const UNKNOWN = "6TqRm2kZp9xW4cV7bN1yH5sL8aF3dG6uJ2eR7mK4nP9vB";

const MEMBERS = [
  { key: MAYA, name: "Maya", you: true, status: 1 },
  { key: SAM, name: "Sam Okafor", you: false, status: 1 },
  { key: ADE, name: "Ade", you: false, status: 0 },
  { key: UNKNOWN, name: null, you: false, status: 0 },
];

const CHEERS: { from: string; text: string; at: number }[] = [
  { from: MAYA, text: "We're 19 days in. Proud of this group.", at: NOW - 4_800 },
  { from: SAM, text: "Payday came early — staying right here until the end.", at: NOW - 46_000 },
  { from: ADE, text: "Ade checking in. Bring the deposit next week.", at: NOW - 200_000 },
  { from: UNKNOWN, text: "Keeping it steady.", at: NOW - 320_000 },
];

const NAMES = { [MAYA]: "Maya", [SAM]: "Sam Okafor", [ADE]: "Ade" };

export function DashboardFixtures() {
  return (
    <div className="flex flex-col gap-10">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <Eyebrow tone="brand">Active · day 19 of 30</Eyebrow>
          <PactBalanceCard
            status="active"
            deposit={50_000_000n}
            interest={1_842_000n}
            groupBonus={430_000n}
            startTs={START}
            termEnd={END}
            members={MEMBERS}
            joinWindowOpen={false}
            now={NOW}
          />
        </div>
        <div className="flex flex-col gap-3">
          <Eyebrow tone="brand">Open · join window, nudge offered</Eyebrow>
          <PactBalanceCard
            status="open"
            deposit={50_000_000n}
            interest={0n}
            groupBonus={0n}
            startTs={NOW + 3 * 86_400}
            termEnd={NOW + 33 * 86_400}
            members={MEMBERS}
            joinWindowOpen
            onNudge={() => undefined}
            now={NOW}
          />
          <Eyebrow tone="brand">Matured · all settled</Eyebrow>
          <PactBalanceCard
            status="matured"
            deposit={50_000_000n}
            interest={18_420_000n}
            groupBonus={1_204_000n}
            startTs={END - 30 * 86_400}
            termEnd={END}
            members={MEMBERS.slice(0, 2).map((member) => ({ ...member, status: 4 }))}
            joinWindowOpen={false}
            now={NOW}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card pad="lg">
          <SectionTitle hint="4 in">Members · light, join window</SectionTitle>
          <MembersList members={MEMBERS} joinWindowOpen onNudge={() => undefined} />
        </Card>
        <Card pad="lg">
          <SectionTitle hint="nudge paused">Members · window closed</SectionTitle>
          <MembersList members={MEMBERS} joinWindowOpen={false} onNudge={() => undefined} />
          <p className="mt-3 text-xs text-muted">
            A nudge is offered only to someone who hasn&apos;t deposited, and only while the join window is open.
          </p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <WallFixture />
        <WallFixture empty optimistic />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <Eyebrow tone="brand">Leave early · running</Eyebrow>
          <div className="mt-3">
            <LeaveEarlyConfirm
              phase="active"
              deposit={50_000_000n}
              interest={1_842_000n}
              busy={false}
              onConfirm={() => undefined}
              onCancel={() => undefined}
            />
          </div>
        </div>
        <div>
          <Eyebrow tone="brand">Leave early · before the start</Eyebrow>
          <div className="mt-3">
            <LeaveEarlyConfirm
              phase="open"
              deposit={50_000_000n}
              interest={0n}
              busy={false}
              onConfirm={() => undefined}
              onCancel={() => undefined}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function WallFixture({ empty = false, optimistic = false }: { empty?: boolean; optimistic?: boolean }) {
  const [text, setText] = useState("");
  return (
    <PactWallView
      cheers={empty ? [] : CHEERS}
      names={NAMES}
      canPost
      text={optimistic ? "" : text}
      onTextChange={setText}
      onSend={() => undefined}
      busy={optimistic}
      status={optimistic ? { kind: "pending", message: "Posting…" } : { kind: "success", message: "Cheer posted." }}
      now={NOW}
    />
  );
}
