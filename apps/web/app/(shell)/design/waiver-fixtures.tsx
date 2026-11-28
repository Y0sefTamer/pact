"use client";

// Fixtures for the hardship flow: the request form before and after a tag is
// picked, the voter card before and after supporting, and all three status
// states the requester can land in. Static data only.

import { useState } from "react";
import { WaiverRequestForm, WaiverStatusCard, WaiverVoterCard, waiverName } from "@/components/waiver";
import { Eyebrow } from "@/components/ui";

const NOW = 1_800_000_000;
const ENDS = NOW + 2 * 86_400 + 9_000;

const MAYA = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

export function WaiverFixtures() {
  const [reason, setReason] = useState<number | null>(null);
  const [note, setNote] = useState("");

  return (
    <div className="flex flex-col gap-10">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <Eyebrow tone="brand">Request · nothing picked yet</Eyebrow>
          <div className="mt-3">
            <WaiverRequestForm
              reason={reason}
              onReason={setReason}
              note={note}
              onNote={setNote}
              onSubmit={() => undefined}
              busy={false}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            The button stays disabled until a tag is picked. The note is optional and never leaves the pact.
          </p>
        </div>
        <div>
          <Eyebrow tone="brand">Request · tag picked, note typed</Eyebrow>
          <div className="mt-3">
            <WaiverRequestForm
              reason={2}
              onReason={() => undefined}
              note="Payday moved and the rent came out twice this month."
              onNote={() => undefined}
              onSubmit={() => undefined}
              busy={false}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <Eyebrow tone="brand">Voter card · 60% needed, 45% so far</Eyebrow>
          <div className="mt-3">
            <WaiverVoterCard
              name="Maya"
              reason="Medical"
              interest={1_842_000n}
              costToViewer={430_000n}
              quorumPercent={60}
              progressPercent={45}
              votedByViewer={false}
              expiresAt={ENDS}
              busy={false}
              onSupport={() => undefined}
              onNotNow={() => undefined}
              now={NOW}
            />
          </div>
        </div>
        <div>
          <Eyebrow tone="brand">Voter card · already supported</Eyebrow>
          <div className="mt-3">
            <WaiverVoterCard
              name={waiverName(undefined, MAYA)}
              reason="Housing"
              interest={923_400n}
              costToViewer={12_400n}
              quorumPercent={60}
              progressPercent={80}
              votedByViewer
              expiresAt={ENDS}
              busy={false}
              onSupport={() => undefined}
              onNotNow={() => undefined}
              now={NOW}
            />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div>
          <Eyebrow tone="brand">Status · pending</Eyebrow>
          <div className="mt-3">
            <WaiverStatusCard
              state="pending"
              reason="Medical"
              quorumPercent={60}
              progressPercent={45}
              interest={1_842_000n}
              expiresAt={ENDS}
              now={NOW}
            />
          </div>
        </div>
        <div>
          <Eyebrow tone="brand">Status · passed</Eyebrow>
          <div className="mt-3">
            <WaiverStatusCard
              state="passed"
              reason="Medical"
              quorumPercent={60}
              progressPercent={100}
              interest={1_842_000n}
              now={NOW}
            />
          </div>
        </div>
        <div>
          <Eyebrow tone="brand">Status · expired</Eyebrow>
          <div className="mt-3">
            <WaiverStatusCard
              state="expired"
              reason="Income"
              quorumPercent={60}
              progressPercent={40}
              interest={1_842_000n}
              now={NOW}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
