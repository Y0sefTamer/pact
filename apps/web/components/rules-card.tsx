import { formatDate, formatUsdc } from "@/lib/pact/format";
import { templateById } from "@/lib/pact/templates";
import { Card, SectionTitle } from "./ui";

/**
 * The plain-English rules card (AGENTS 4.8): what you add, by when, and exactly
 * what you keep if you leave. No bps, no indices, no PDAs.
 */
export function RulesCard({
  template,
  minDeposit,
  startTs,
  termEnd,
  completionBps,
}: {
  template: number;
  minDeposit: bigint;
  startTs: number;
  termEnd: number;
  completionBps: number;
}) {
  const preset = templateById(template);
  const completion = Math.round(completionBps / 100);

  return (
    <Card>
      <SectionTitle hint="no fine print">The rules, in plain words</SectionTitle>
      <p className="text-base leading-relaxed text-body">
        Deposit <strong className="font-semibold text-ink">{formatUsdc(minDeposit)}</strong> by{" "}
        <strong className="font-semibold text-ink">{formatDate(startTs)}</strong>. Leave it in until{" "}
        <strong className="font-semibold text-ink">{formatDate(termEnd)}</strong>.
      </p>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed text-body-soft">
        <li>You keep every dollar you put in. Always.</li>
        <li>If you leave early, you lose the interest you earned so far. It goes to the people who stayed.</li>
        <li>
          If at least {completion}% of the group makes it to the end, everyone who stayed splits a group bonus.
        </li>
        <li>If you hit real hardship, the group can vote to let you out with your interest intact.</li>
      </ul>
      <p className="mt-4 border-t border-hairline pt-3 text-xs text-muted">
        {preset.emoji} {preset.name} · {preset.maxMembers} people max · one hardship pass
      </p>
    </Card>
  );
}
