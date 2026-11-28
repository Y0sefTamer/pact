# Browser wallet QA status

What this environment can prove about the browser flow, what it cannot, and the
click-through a human still has to do. Written at the end of Batch 8.

## Summary

| Layer | How it is verified | Status |
|---|---|---|
| Program logic (math, 11 instructions, guards, solvency) | `cargo test -p pact` (LiteSVM, clock warps) | **30 tests pass** — see the batch report |
| App action/read layer on devnet | `pnpm devnet:ui` — the exact functions the buttons call, two fresh keypairs | **passes** (Batch 7; re-run before a demo) |
| Crank / 90-second Demo Sprint | `pnpm devnet:crank` — create → join → fund → start → accrue → finalize → claim, no member signature | **passes on devnet** (Batch 8 run, pact `8rgpdD7iHCprki8zqKgcxYLypJTwUo5ZjMuCStPqhpC5`) |
| Browser, no wallet installed | `node scripts/browser-qa.mjs` — every route renders, the gate is what a visitor sees, `?demo=1` hides/shows the sprint, zero console errors, at 390 and 1280 | **10/10 pass** |
| Brand and contrast in the browser | `node scripts/brand-audit.mjs /design /new /pact/<pact> /recap/<pact>` at 390 and 1280 | **passes** |
| Real Wallet Standard wallet: connect, sign `join_pact`, sign `early_exit` | A human, with Phantom or Solflare, on devnet | **NOT RUN — no browser wallet exists in this environment** |
| Pollar sign-in and the sponsored transfer into an inbox | A human, with a Pollar account (`NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` set) | **NOT RUN — Google OAuth / emailed code needs an interactive browser** |

A headless browser without an extension can prove the *gate* and the *error
paths*; it cannot prove a signature prompt, a wallet rejection, or a device
approval. Those are the only unverified steps left, and they are clicks, not
logic: every instruction behind them is exercised by `devnet:ui` and
`devnet:crank` with real keypairs on devnet.

## What the automated browser checks actually assert

`apps/web/scripts/browser-qa.mjs` (exit code 1 on any failure) checks, at 390×844
and 1280×800:

1. `/new` lists Group Trip, Shared Milestone and 30-Day Discipline and does **not**
   mention Demo Sprint.
2. `/new?demo=1` exposes Demo Sprint with its `$10.00` deposit and 90-second blurb.
3. `/pact/<demo>` shows "Connect a wallet to continue" and the account chips to a
   visitor with no wallet — the gate, not a crash.
4. `/recap/<demo>` renders "N of M finished together" and the "Start your own pact"
   call to action from live chain data.
5. `/design` renders the palette, the active-pact dashboard, the hardship fixtures
   and the recap fixtures.
6. No page logs a console error or throws.

Headings render in uppercase (Oswald), so the script compares text case-insensitively.

## The click-through a human still has to do

Two wallets (Phantom A and Phantom B) on devnet, plus one Pollar account if the
sponsored transfer is being shown. Expected result after each step:

1. **Landing** — "Connect wallet" lists the installed Wallet Standard wallets; A
   connects and the chip turns green with a short address.
2. **Fund the fee** — a fresh wallet has no SOL. "Get devnet SOL" (`POST /api/drip`)
   sends 0.05 SOL once per wallet and returns the signature.
3. **Create** — `/new?demo=1` → Demo Sprint → sign `create_pact` → the invite page
   for the new pact appears with the rules card.
4. **Join** — B opens the invite link, connects, signs `join_pact`. The member list
   shows "Hasn't deposited" for B until the deposit lands.
5. **Fund** — "Get test USDC" then "Deposit $10". One signature sends to the member
   inbox and reconciles it. Both members must reach "Deposited" before the 20-second
   join window closes.
6. **Dashboard** — once the pact starts, the dark card shows the deposit, interest
   ticking in emerald, "Day 1 of 1" and both members; interest must match the
   on-chain index (the same assertion `devnet:ui` makes).
7. **Leave early** — A taps "Leave this pact": the alert card states that A keeps the
   whole deposit and gives up the earned interest. Cancel, then confirm on the second
   run — A receives exactly the deposit back and B's Group Bonus grows.
8. **Waiver** — B asks the group for help with a tag; A sees the voter card with B's
   interest, the exact cost to A, "50% needed, 0% so far", Support / Not now. "Not
   now" must send nothing; Support must move the progress bar.
9. **Wall** — a cheer appears immediately (optimistic) and survives a reload.
10. **Recap** — after the crank settles the pact, `/recap/<pact>` shows the numbers
    and the OG image loads at its `og:image` URL.

Record the date, the wallet extensions and the signatures in the batch notes when
this is first run for real.

## Reproducing the automated half

```bash
# 1. app + program
CARGO_HOME="$PWD/.cache/cargo" cargo test -p pact
pnpm devnet:seed && pnpm devnet:ui && pnpm devnet:crank

# 2. browser (dev server on localhost:3000)
pnpm dev
node apps/web/scripts/browser-qa.mjs
node apps/web/scripts/brand-audit.mjs /design /new /pact/<pact> /recap/<pact>
```

`browser-qa.mjs` reads `QA_PACT` (default: the seeded demo pact) and
`SHOT_BASE` (default `http://localhost:3000`). Open the app at `localhost`, not
`127.0.0.1`, so the URLs you review and the ones in this repo line up.
