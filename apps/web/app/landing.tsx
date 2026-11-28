import Link from "next/link";
import { ButtonLink, Card, Eyebrow, Money, ProgressBar, StatusBadge } from "@/components/ui";

// Marketing landing at `/`. Server-rendered: no wallet, no sign-in, no client JS
// beyond the primitives. Full-width (1200px) — the app screens keep their own
// phone column in `app/(shell)`.

const CONTAINER = "mx-auto w-full max-w-[1200px] px-8";

const STATS = [
  { value: "100%", label: "of your deposit is always yours" },
  { value: "70 / 30", label: "forfeited interest goes to friends who stay and the Group Bonus" },
  { value: "≥ 80%", label: "of the group finishing unlocks the Group Bonus" },
  { value: "Gasless", label: "deposits, so no network fee to pay" },
];

const STEPS = [
  {
    number: "01",
    title: "Pick a goal",
    body: "Choose a template, set an amount and an end date. Pact turns it into rules anyone can read.",
  },
  {
    number: "02",
    title: "Deposit together",
    body: "Friends join by invite and deposit USDC. Your deposit earns interest and is never penalized.",
  },
  {
    number: "03",
    title: "Stay and get paid",
    body: "Finish with the group and collect your deposit, your interest and a share of the Group Bonus.",
  },
];

const MEMBERS = ["M", "A", "S", "J"];

export function Landing() {
  return (
    <div className="flex flex-col bg-white font-sans text-body">
      {/* Hero ------------------------------------------------------------------ */}
      <section className="relative overflow-hidden bg-ink">
        {/* Monochrome rings: the circle motif. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -right-[220px] -top-[160px] h-[720px] w-[720px] rounded-full border border-charcoal"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-[60px] top-5 h-[420px] w-[420px] rounded-full border border-charcoal"
        />

        <div className={`${CONTAINER} relative`}>
          <nav className="flex h-[88px] items-center justify-between">
            <Link href="/" aria-label="Pact home" className="display rounded-none bg-crimson px-3.5 py-1.5 text-[24px] text-white">
              PACT
            </Link>
            <div className="flex items-center gap-8">
              <a href="#how" className="hidden text-base font-semibold text-body-invert hover:text-white md:inline">
                How it works
              </a>
              <a href="#rules" className="hidden text-base font-semibold text-body-invert hover:text-white md:inline">
                The rules
              </a>
              <ButtonLink href="/new" size="bar">
                Start a pact
              </ButtonLink>
            </div>
          </nav>

          <div className="grid grid-cols-1 items-center gap-16 pb-[112px] pt-[72px] lg:grid-cols-2">
            <div>
              <Eyebrow tone="dark" className="flex items-center gap-2.5">
                <span aria-hidden className="inline-block h-2.5 w-2.5 bg-crimson" />
                Group savings on Solana
              </Eyebrow>
              <h1 className="display mt-6 text-[clamp(52px,8vw,104px)] text-white">
                Save together.
                <br />
                Keep every dollar.
              </h1>
              <div aria-hidden className="my-8 h-2 w-24 bg-crimson" />
              <p className="max-w-[540px] text-[20px] leading-[1.6] text-body-invert">
                A pact is a small group depositing toward the same date. Stay to the end and you keep every dollar plus
                the interest. Leave early and you still get every dollar back. You only give up the interest.
              </p>
              <div className="mt-10 flex flex-wrap gap-4">
                <ButtonLink href="/new" size="lg">
                  Start a pact
                </ButtonLink>
                <a
                  href="#how"
                  className="inline-flex min-h-14 w-auto items-center justify-center rounded-xl border border-body px-8 text-lg font-bold text-white transition-colors hover:border-muted-quiet focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson"
                >
                  See how it works
                </a>
              </div>
              <p className="mt-6 text-sm text-muted-quiet">Devnet demo. Interest is simulated.</p>
            </div>

            {/* Sample pact: the one dark, high-stakes surface on the page. */}
            <Card tone="raised" pad="lg" className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-3">
                <Eyebrow tone="dark">Sample pact · 30-day challenge</Eyebrow>
                <StatusBadge on="dark">Active</StatusBadge>
              </div>
              <div>
                <Eyebrow tone="dark">Your deposit</Eyebrow>
                <Money size="hero" tone="dark" className="mt-2">
                  $500.00
                </Money>
              </div>
              <div className="flex items-end justify-between gap-4 border-t border-body pt-5">
                <div>
                  <Eyebrow tone="dark">Interest so far</Eyebrow>
                  <Money size="xl" tone="dark" positive className="mt-2">
                    +$18.42
                  </Money>
                </div>
                <p className="text-base text-body-invert">Day 19 of 30</p>
              </div>
              <ProgressBar percent={62} tone="light" label="Sample pact progress" />
              <div className="flex items-center justify-between gap-4">
                <div className="flex">
                  {MEMBERS.map((initial, index) => (
                    <span
                      key={initial}
                      aria-hidden
                      className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-charcoal bg-ink font-bold text-white ${
                        index === 0 ? "" : "-ml-2.5"
                      }`}
                    >
                      {initial}
                    </span>
                  ))}
                </div>
                <p className="text-base text-body-invert">4 friends, all deposited</p>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Numbers --------------------------------------------------------------- */}
      <section className="border-b border-hairline bg-white">
        <div className={`${CONTAINER} grid grid-cols-1 gap-10 py-[72px] sm:grid-cols-2 lg:grid-cols-4`}>
          {STATS.map((stat) => (
            <div key={stat.value}>
              <p className="figure text-[56px] text-ink">{stat.value}</p>
              <p className="mt-3 text-base leading-normal text-muted">{stat.label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works ---------------------------------------------------------- */}
      <section id="how" className="bg-alabaster">
        <div className={`${CONTAINER} py-[104px]`}>
          <Eyebrow tone="brand">How it works</Eyebrow>
          <h2 className="display mt-4 text-[clamp(40px,6vw,72px)] text-ink">
            Three steps.
            <br />
            One shared date.
          </h2>
          <div className="mt-14 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((step) => (
              <Card key={step.number} pad="lg">
                <div className="flex h-12 w-12 items-center justify-center rounded-none bg-crimson">
                  <span className="display text-[24px] text-white">{step.number}</span>
                </div>
                <h3 className="display mt-7 text-[28px] text-ink">{step.title}</h3>
                <p className="mt-3 text-[18px] leading-[1.6] text-body-soft">{step.body}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* The rules ------------------------------------------------------------- */}
      <section id="rules" className="bg-white">
        <div className={`${CONTAINER} py-[104px]`}>
          <Eyebrow tone="brand">The rules</Eyebrow>
          <h2 className="display mt-4 text-[clamp(40px,6vw,72px)] text-ink">
            Rules everyone
            <br />
            can read.
          </h2>
          <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card tone="quiet" pad="xl" className="flex flex-col gap-6">
              <Eyebrow>If someone leaves early</Eyebrow>
              <h3 className="display text-[36px] text-ink">
                They keep their deposit. Their interest goes to the friends who stay.
              </h3>
              <div>
                <ProgressBar percent={70} split thickness="thick" label="Interest split" />
                <div className="mt-3 flex justify-between gap-4 text-base text-body-soft">
                  <span>70% to friends who stay</span>
                  <span>30% to the Group Bonus</span>
                </div>
              </div>
              <div className="rounded-xl border border-alert-line bg-alert-tint px-5 py-4 text-base leading-normal text-crimson">
                Leaving early costs interest only. A deposit is never penalized.
              </div>
            </Card>

            <Card tone="dark" pad="xl" className="flex flex-col gap-6">
              <div className="flex items-center justify-between gap-3">
                <Eyebrow tone="dark">Ask the group for help</Eyebrow>
                <StatusBadge on="dark" tone="alert">
                  Medical
                </StatusBadge>
              </div>
              <h3 className="display text-[36px] text-white">Maya needs to leave early.</h3>
              <Card tone="raised" className="flex flex-col gap-4">
                <div className="flex justify-between gap-4 text-base text-body-invert">
                  <span>Maya&apos;s interest so far</span>
                  <strong className="tabular-nums text-white">$1.84</strong>
                </div>
                <div className="flex justify-between gap-4 text-base text-body-invert">
                  <span>Your Group Bonus drops by about</span>
                  <strong className="tabular-nums text-white">$0.43</strong>
                </div>
                <div>
                  <ProgressBar percent={75} tone="light" label="Support needed so far" />
                  <p className="mt-2.5 text-sm text-muted-quiet">60% needed · 45% so far</p>
                </div>
              </Card>
              <div className="flex flex-wrap gap-3">
                <span className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-yield-bright px-5 text-base font-bold text-ink">
                  Support
                </span>
                <span className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-body px-5 text-base font-semibold text-white">
                  Not now
                </span>
              </div>
            </Card>
          </div>
        </div>
      </section>

      {/* Closing CTA ----------------------------------------------------------- */}
      <section id="start" className="bg-crimson">
        <div className={`${CONTAINER} flex flex-col items-start gap-8 py-[104px]`}>
          <h2 className="display text-[clamp(44px,7vw,88px)] text-white">
            Ready to save
            <br />
            with friends?
          </h2>
          <p className="max-w-[520px] text-[20px] leading-[1.6] text-white">
            Start a pact in a minute. Share the link. Stay the course together.
          </p>
          <ButtonLink href="/new" variant="inverse" size="lg">
            Start a pact
          </ButtonLink>
        </div>
      </section>

      {/* Footer ---------------------------------------------------------------- */}
      <footer className="bg-ink">
        <div className={`${CONTAINER} flex flex-col items-start justify-between gap-6 py-10 sm:flex-row sm:items-center`}>
          <span className="display rounded-none bg-crimson px-3.5 py-1.5 text-[20px] text-white">PACT</span>
          <p className="max-w-[640px] text-sm leading-[1.6] text-muted-quiet">
            Built on Solana with Pollar. Devnet demo: interest is simulated, and mainnet would use a lending protocol.
          </p>
        </div>
      </footer>
    </div>
  );
}
