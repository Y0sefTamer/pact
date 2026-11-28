import { formatDate, formatUsdc } from "@/lib/pact/format";
import { templateById } from "@/lib/pact/templates";
import { Card } from "./ui";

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
      <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">The rules, in plain words</h2>
      <p className="mt-3 text-base leading-relaxed text-stone-800">
        Add <strong>{formatUsdc(minDeposit)}</strong> by <strong>{formatDate(startTs)}</strong>. Leave it in
        until <strong>{formatDate(termEnd)}</strong>.
      </p>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed text-stone-600">
        <li>You keep every dollar you put in. Always.</li>
        <li>If you leave early, you lose the interest you earned so far. It goes to the people who stayed.</li>
        <li>
          If at least {completion}% of the group makes it to the end, everyone who stayed splits a group bonus
          from the reserve.
        </li>
        <li>If you hit real hardship, the group can vote to let you out with your interest intact.</li>
      </ul>
      <p className="mt-3 text-xs text-stone-400">
        {preset.emoji} {preset.name} · {preset.maxMembers} people max · one hardship pass
      </p>
    </Card>
  );
}
