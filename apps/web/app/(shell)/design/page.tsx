import type { Metadata } from "next";
import { Button, Card, Empty, Eyebrow, Money, ProgressBar, SectionTitle, Stat, StatusBadge, TxState } from "@/components/ui";
import { FundSteps, MemberRow, PactHero } from "@/components/pact-parts";
import { PageHero } from "@/components/page-hero";
import { AccountStateFixtures } from "./account-fixtures";
import { DashboardFixtures } from "./dashboard-fixtures";
import { WaiverFixtures } from "./waiver-fixtures";
import { RecapFixtures } from "./recap-fixtures";
import { SolDripFixtures } from "./drip-fixtures";

export const metadata: Metadata = {
  title: "Design system — Pact",
  description: "Every Pact primitive in light and dark. The reference for docs/brand.md.",
};

// Live reference for docs/brand.md. Static by design: no wallet, no data, so it
// can be screenshotted at 390 and 1280 on any machine.

const COLORS = [
  { token: "--color-crimson", name: "Crimson", role: "Brand, CTA, progress" },
  { token: "--color-ink", name: "Obsidian", role: "Dark ground, hero cards" },
  { token: "--color-charcoal", name: "Slate Charcoal", role: "Elevated dark surface" },
  { token: "--color-white", name: "White", role: "Light card surface" },
  { token: "--color-alabaster", name: "Alabaster", role: "Page ground" },
  { token: "--color-hairline", name: "Hairline", role: "1px separators" },
  { token: "--color-muted", name: "Muted", role: "Quiet text on light" },
  { token: "--color-muted-quiet", name: "Muted on dark", role: "Quiet text on obsidian" },
  { token: "--color-body", name: "Body", role: "Body copy on light" },
  { token: "--color-body-invert", name: "Body on dark", role: "Body copy on obsidian" },
  { token: "--color-yield", name: "Emerald", role: "Interest, completion" },
  { token: "--color-yield-bright", name: "Emerald bright", role: "Same, on dark" },
  { token: "--color-yield-deep", name: "Emerald deep", role: "Small green text on white" },
  { token: "--color-alert-tint", name: "Alert tint", role: "Soft alert surface" },
  { token: "--color-alert-line", name: "Alert line", role: "Soft alert border" },
];

function Panel({ tone, title, children }: { tone: "light" | "dark"; title: string; children: React.ReactNode }) {
  const shell =
    tone === "dark" ? "rounded-2xl bg-ink p-6 text-body-invert" : "rounded-2xl border border-hairline bg-white p-6";
  return (
    <div className={shell}>
      <Eyebrow tone={tone}>{title}</Eyebrow>
      <div className="mt-6">{children}</div>
    </div>
  );
}

function Block({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mt-16 border-t border-hairline pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Eyebrow tone="brand">{title}</Eyebrow>
        {hint ? <span className="text-xs text-muted">{hint}</span> : null}
      </div>
      <div className="mt-8">{children}</div>
    </section>
  );
}

export default function DesignPage() {
  return (
    <>
      <PageHero
        eyebrow="Brand pass · live reference"
        title="One focus per screen."
        body={
          <>
            Every primitive in the Pact UI kit, in light and dark. Spec and contrast notes live in{" "}
            <code className="text-body-invert">docs/brand.md</code>; colours are tokens, so this page shows names
            rather than hex values.
          </>
        }
      />
      <div className="mx-auto w-full max-w-[1000px] px-6 py-10 sm:px-8">

      <Block title="Palette" hint="15 tokens in globals.css">
        <ul className="grid grid-cols-1 gap-x-10 gap-y-0 sm:grid-cols-2 lg:grid-cols-3">
          {COLORS.map((colour) => (
            <li key={colour.token} className="flex items-center gap-4 border-b border-hairline py-3">
              <span
                aria-hidden
                className="h-8 w-8 shrink-0 border border-hairline"
                style={{ background: `var(${colour.token})` }}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">{colour.name}</span>
                <span className="block text-xs text-muted">{colour.role}</span>
              </span>
            </li>
          ))}
        </ul>
      </Block>

      <Block title="Type" hint="Oswald 700 / Inter 400·600·700">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <Eyebrow>Display</Eyebrow>
            <p className="display mt-3 text-[64px] text-ink">Save together.</p>
            <p className="display mt-2 text-[32px] text-ink">Keep every dollar.</p>
            <p className="mt-8 max-w-[52ch] text-base leading-relaxed text-body">
              Body copy is Inter 400 at 16/26. Tight enough to read on a phone, loose enough to breathe in the whitespace
              around it.
            </p>
            <p className="mt-4 text-sm font-semibold text-ink">Inter 600 carries every button label and number label.</p>
          </div>
          <div>
            <Eyebrow>Figures</Eyebrow>
            <Money size="hero">$1,240.50</Money>
            <div className="mt-6 flex items-end justify-between gap-4 border-t border-hairline pt-4">
              <Money size="xl" positive>
                +$18.40
              </Money>
              <Money size="md">$320.00</Money>
            </div>
            <p className="mt-4 text-xs text-muted">
              Tabular figures at every size, so a ticking number never relayouts the row.
            </p>
          </div>
        </div>
      </Block>

      <Block title="Buttons" hint="crimson = money · emerald = group approval">
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel tone="light" title="On light">
            <div className="grid gap-3">
              <Button>Deposit $50</Button>
              <Button variant="secondary">Invite a friend</Button>
              <Button variant="support">Support</Button>
              <div className="grid grid-cols-2 gap-3">
                <Button variant="ghost" size="sm">
                  Not now
                </Button>
                <Button variant="danger" size="sm">
                  Leave early
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Button loading>Confirming…</Button>
                <Button variant="secondary" disabled>
                  Unavailable
                </Button>
              </div>
            </div>
          </Panel>
          <Panel tone="dark" title="On obsidian">
            <div className="grid gap-3">
              <Button>Deposit $50</Button>
              <Button variant="support">Support</Button>
              <Button variant="ghost-dark">Ask the group for help</Button>
              <Button variant="ghost-dark" size="sm">
                Not now
              </Button>
              <Button loading>Confirming…</Button>
            </div>
          </Panel>
        </div>
      </Block>

      <Block title="Cards" hint="12–20px radius, hairline, no shadow">
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <SectionTitle hint="light">Your pact</SectionTitle>
            <Eyebrow>Your deposit</Eyebrow>
            <Money size="xl" className="mt-2">
              $320.00
            </Money>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Stat label="Interest so far" value="+$4.12" sub="Paid at the end date" />
              <Stat label="Group Bonus" value="$0.00" sub="Needs 80% to finish" />
            </div>
            <div className="mt-5">
              <Eyebrow>Deposits in</Eyebrow>
              <ProgressBar percent={62} label="Deposits in" className="mt-2" />
            </div>
          </Card>
          <Card tone="dark">
            <SectionTitle tone="dark" hint="dark">
              Active balance
            </SectionTitle>
            <Eyebrow tone="dark">Your deposit</Eyebrow>
            <Money size="xl" tone="dark" className="mt-2">
              $320.00
            </Money>
            <Money size="lg" tone="dark" positive className="mt-1 text-[22px]">
              +$4.12 interest
            </Money>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Stat tone="dark" label="Group Bonus" value="$0.00" sub="At maturity" />
              <Stat tone="dark" label="Days left" value="12" sub="Ends Dec 10" />
            </div>
            <div className="mt-5">
              <Eyebrow tone="dark">Time left</Eyebrow>
              <ProgressBar percent={70} tone="dark" label="Time left" className="mt-2" />
            </div>
          </Card>
        </div>
      </Block>

      <Block title="Status" hint="never colour alone — every badge has words">
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel tone="light" title="On light">
            <div className="flex flex-wrap gap-2">
              <StatusBadge>Open</StatusBadge>
              <StatusBadge>Funded</StatusBadge>
              <StatusBadge tone="positive">Completed</StatusBadge>
              <StatusBadge tone="alert">Leaving early</StatusBadge>
            </div>
          </Panel>
          <Panel tone="dark" title="On obsidian">
            <div className="flex flex-wrap gap-2">
              <StatusBadge on="dark">Active</StatusBadge>
              <StatusBadge on="dark" tone="positive">
                Matured
              </StatusBadge>
              <StatusBadge on="dark" tone="alert">
                Quorum failed
              </StatusBadge>
            </div>
          </Panel>
        </div>
      </Block>

      <Block title="Progress" hint="crimson fill · 70 / 30 split for interest">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="space-y-8">
            <div>
              <Eyebrow>62% — join window</Eyebrow>
              <ProgressBar percent={62} label="Join window" className="mt-3" />
            </div>
            <div>
              <Eyebrow>100% — complete</Eyebrow>
              <ProgressBar percent={100} label="Complete" className="mt-3" />
            </div>
            <div>
              <Eyebrow>Interest split — 70% stays with members, 30% to the group bonus</Eyebrow>
              <ProgressBar percent={70} split label="Interest split" className="mt-3" />
            </div>
          </div>
          <div className="rounded-2xl bg-ink p-6">
            <div className="space-y-8">
              <div>
                <Eyebrow tone="dark">45% — support so far</Eyebrow>
                <ProgressBar percent={45} tone="dark" label="Support so far" className="mt-3" />
              </div>
              <div>
                <Eyebrow tone="dark">Interest split</Eyebrow>
                <ProgressBar percent={70} tone="dark" split label="Interest split" className="mt-3" />
              </div>
            </div>
          </div>
        </div>
      </Block>

      <Block title="Transaction states" hint="pending · success · failure">
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel tone="light" title="On light">
            <div className="[&>*+*]:mt-4">
              <TxState status={{ kind: "pending", message: "Confirming your deposit…" }} />
              <TxState status={{ kind: "success", message: "Deposit in. Your pact starts Dec 1." }} />
              <TxState status={{ kind: "error", message: "That didn't go through. Your money didn't move — try again." }} />
            </div>
          </Panel>
          <Panel tone="dark" title="On obsidian">
            <div className="[&>*+*]:mt-4">
              <TxState on="dark" status={{ kind: "pending", message: "Confirming your support…" }} />
              <TxState on="dark" status={{ kind: "success", message: "Support counted. 45% of the 60% needed." }} />
              <TxState on="dark" status={{ kind: "error", message: "The vote window closed. Nothing was sent." }} />
            </div>
          </Panel>
        </div>
      </Block>

      <Block title="Active pact dashboard" hint="dark money card · members · wall · leave early">
        <DashboardFixtures />
      </Block>

      <Block title="Hardship and waiver" hint="request · vote · pending / passed / expired">
        <WaiverFixtures />
      </Block>

      <Block title="Recap" hint="finished together · the numbers · start your own pact">
        <RecapFixtures />
      </Block>

      <Block title="Account gating" hint="email adds money · wallet signs">
        <AccountStateFixtures />
      </Block>

      <Block title="Devnet SOL" hint="the member pays their own fee; the drip removes the faucet step">
        <SolDripFixtures />
      </Block>

      <Block title="Invite and fund" hint="the pact screen: dark hero, members, money steps">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <PactHero
              name="Group Trip"
              each={50_000_000n}
              memberCount={2}
              maxMembers={8}
              startTs={1_800_000_000}
              termEnd={1_802_592_000}
              status="open"
              fundedCount={1}
              minMembers={2}
            />
            <Card pad="lg">
              <SectionTitle hint="3 in">Who&apos;s in</SectionTitle>
              <ul className="divide-y divide-hairline">
                <MemberRow index={1} member={{ key: "a", you: true, status: 1 }} />
                <MemberRow
                  index={2}
                  member={{ key: "b", you: false, status: 0 }}
                  action={<span className="eyebrow text-[10px] text-muted">Nudge</span>}
                />
                <MemberRow index={3} member={{ key: "c", you: false, status: 2 }} />
              </ul>
            </Card>
          </div>
          <div className="flex flex-col gap-6">
            <Card pad="lg">
              <Eyebrow>Fund flow · transfer</Eyebrow>
              <div className="mt-4">
                <FundSteps current={1} />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-body-soft">
                Step 1 while the money is on its way into the member&apos;s deposit address.
              </p>
            </Card>
            <Card pad="lg">
              <Eyebrow>Fund flow · confirm</Eyebrow>
              <div className="mt-4">
                <FundSteps current={2} />
              </div>
              <p className="mt-4 text-sm leading-relaxed text-body-soft">
                Step 2 after the transfer is sent, while the pact is being reconciled.
              </p>
            </Card>
          </div>
        </div>
      </Block>

      <Block title="Shape and empty" hint="sharp mark, rounded containers">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="border border-hairline bg-white p-6">
            <Eyebrow>Step box</Eyebrow>
            <div className="mt-4 flex items-center gap-3">
              <span className="display flex h-8 w-8 items-center justify-center rounded-none bg-crimson text-[14px] text-white">
                1
              </span>
              <span className="display flex h-8 w-8 items-center justify-center rounded-none border border-hairline text-[14px] text-muted">
                2
              </span>
              <span className="display flex h-8 w-8 items-center justify-center rounded-none border border-hairline text-[14px] text-muted">
                3
              </span>
            </div>
            <p className="mt-4 text-xs text-muted">0px radius. Never a pill.</p>
          </div>
          <div className="border border-hairline bg-white p-6">
            <Eyebrow>Wordmark</Eyebrow>
            <span className="display mt-4 inline-block rounded-none bg-crimson px-3.5 py-1.5 text-[15px] text-white">
              PACT
            </span>
            <p className="mt-4 text-xs text-muted">Solid crimson, Oswald 700, white caps.</p>
          </div>
          <div>
            <Eyebrow>Empty</Eyebrow>
            <div className="mt-4">
              <Empty>No cheers yet. Be the first to say something kind.</Empty>
            </div>
          </div>
        </div>
      </Block>

      <footer className="mt-16 border-t border-hairline pb-4 pt-6 text-xs text-muted">
        Screenshot with <code className="text-ink">pnpm shot /design</code> → .tmp/shots/design-390.png and
        design-1280.png.
      </footer>
      </div>
    </>
  );
}
