# Pact — group commitment savings on Solana

A pact is a small group saving toward one shared date. Everyone locks the same amount of USDC; at the
end date the group collects their deposit, the interest it earned and a share of a Group Bonus.

The rules fit on a card:

- **You never lose money you put in.** Your deposit comes back in full, whatever happens.
- **Leaving early costs only interest.** You keep every dollar; the interest you had earned goes to the
  friends who stay (70%) and to the Group Bonus (30%).
- **Finishing together pays a bonus.** If at least 80% of the group reaches the end date, the reserve
  pays out a Group Bonus that the stayers split.
- **Real hardship gets a way out.** A member can ask the group to let them leave with their interest
  intact. Peers vote; if the quorum agrees, every stayer shares the cost. Nobody is named and nothing
  is published.

This is a 48-hour hackathon build: devnet only, mock yield source, SPL Token only.

## Repo shape

```
programs/pact      Anchor program: 11 instructions, math core, LiteSVM tests
packages/client    Codama-generated client (the only way the app builds instructions)
apps/web           Next.js App Router app (mobile-first, 390px)
scripts/devnet     seed, check, lifecycle, ui-flow and crank proofs against devnet
docs/              brand spec, Pollar spike, browser wallet QA
```

## Toolchain

Pinned in Batch 1 and recorded here so a fresh clone resolves the same versions.

| Piece | Version |
|---|---|
| Anchor CLI | 0.32.1 |
| `anchor-lang` / `anchor-spl` | 0.32.3 (pinned with `=`, `Cargo.lock` committed) |
| Solana CLI | 3.1.14 (Agave), platform-tools v1.52 (SBF rustc 1.89.0) |
| Host Rust | 1.98.1 |
| Node.js / pnpm | 24.10.0 / **10.20.0** (`packageManager` in `package.json`) |
| Next.js / React | 16.4.6 / 19.3.0 |
| Pollar SDK | `@pollar/react` 0.12.0 + `@pollar/core` 0.12.0 |
| Program ID (devnet) | `jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw` |

## Setup from a clean clone

**pnpm is pinned; let Corepack provide it.** The repo sets `"packageManager": "pnpm@10.20.0"` and
commits `pnpm-lock.yaml`, and the workspace uses `workspace:*` links, so npm and yarn will not work.

```bash
corepack enable                                  # Node 24 ships Corepack; this makes pnpm available
corepack prepare pnpm@10.20.0 --activate         # exact version from package.json
pnpm --version                                   # must print 10.20.0
pnpm install                                     # installs apps/web, packages/*, root scripts
```

If `corepack enable` cannot write its shims (some CI images), use `corepack pnpm install` instead of
`pnpm install` for one-off commands, or install pnpm 10.20.0 globally — but do not let a different
major version rewrite the lockfile.

Environment:

```bash
cp .env.example apps/web/.env.local              # Pollar keys may stay as placeholders
```

`apps/web/.env.local` is gitignored. `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` may be a placeholder: the
app runs fully with a Wallet Standard wallet, and only shows the Pollar sign-in when a key is present.
`SOLANA_KEYPAIR_PATH` is needed by the server routes that spend devnet SOL (crank, drip, faucet) and
by the devnet scripts; the keypair itself is never committed.

Program and tests:

```bash
CARGO_HOME="$PWD/.cache/cargo" anchor build      # writes target/deploy/pact.so + target/idl/pact.json
CARGO_HOME="$PWD/.cache/cargo" cargo test -p pact
```

The LiteSVM tests load `target/deploy/pact.so`, so `anchor build` must run first. They drive real
transactions against an in-process VM and move time by rewriting the `Clock` sysvar — no sleeps.
30 tests cover the happy path, the 70/30 forfeit split, the last-member exit, the sybil pair, every
waiver failure mode, deposit guards, account-substitution and re-initialization checks, and the
solvency invariant after every scenario.

`SCALE = 1e12`, `BPS = 10_000`, `STAYER_SHARE_BPS = 7_000`; amounts are `u64` base units, indices
`u128`, all math checked.

## Devnet deployment

The program is deployed behind the upgradeable loader and the seed created the singleton `Config`, a
6-decimal mock USDC mint, a funded yield source and one demo pact. All of it is public; the
machine-readable copy is `scripts/devnet/devnet.json`, and `pnpm devnet:seed` re-prints it.

| Thing | Address |
|---|---|
| Program | [`jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw`](https://explorer.solana.com/address/jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw?cluster=devnet) |
| ProgramData | [`7V4fR1x9hKM6e36dBfPyERYsfTCA36djPMTpMjaMFvvh`](https://explorer.solana.com/address/7V4fR1x9hKM6e36dBfPyERYsfTCA36djPMTpMjaMFvvh?cluster=devnet) |
| `Config` PDA | [`JE9JcFcqFsabwaX9WLpsCu5JEHxn9mAJ9jmF1BDHnBcc`](https://explorer.solana.com/address/JE9JcFcqFsabwaX9WLpsCu5JEHxn9mAJ9jmF1BDHnBcc?cluster=devnet) |
| Mock USDC mint (`pUSDC`, 6 dp) | [`Bqhfm26BKzE77UwHyjUsNvtW6e73T3qf25u6yfHFVkjG`](https://explorer.solana.com/address/Bqhfm26BKzE77UwHyjUsNvtW6e73T3qf25u6yfHFVkjG?cluster=devnet) |
| Yield source token account (5,000 USDC, owned by `Config`) | [`6XCqd86EZ91xNUAxsfSPE7Pb38RyYYKn5BaEWwgKozpA`](https://explorer.solana.com/address/6XCqd86EZ91xNUAxsfSPE7Pb38RyYYKn5BaEWwgKozpA?cluster=devnet) |
| Demo pact (`pact_id 1`, Group Trip, **Open**) | [`DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo`](https://explorer.solana.com/address/DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo?cluster=devnet) |
| Demo vault | [`7NqDEe8QJTtmDse7DYFdCyNQR9pDr5daD35cBR5kUX3s`](https://explorer.solana.com/address/7NqDEe8QJTtmDse7DYFdCyNQR9pDr5daD35cBR5kUX3s?cluster=devnet) |
| Demo reserve | [`97fJgadMzTiV51sxz5wKEEvEccdh3FN56WL14UG86vKF`](https://explorer.solana.com/address/97fJgadMzTiV51sxz5wKEEvEccdh3FN56WL14UG86vKF?cluster=devnet) |

Deploy authority (devnet only, public key): `24pcA3uaDXbcvcHyoeK86vhuruqnbESobwf6FLFvDwbo`.

```bash
CARGO_HOME="$PWD/.cache/cargo" anchor build   # target/deploy/pact.so + target/idl/pact.json
pnpm client:generate                          # Codama: IDL -> packages/client/src/generated
pnpm devnet:seed                              # Config + mock USDC + funded yield_src + demo pact
pnpm devnet:check                             # create -> join -> reconcile with the generated client
pnpm devnet:lifecycle                         # the same pact through start -> accrue -> finalize -> claim
pnpm devnet:ui                                # the app's own action/read code, driven on devnet
pnpm devnet:crank                             # the 90-second Demo Sprint, settled by the crank
```

- `devnet:check` (Batch 5 proof) generates two throwaway member keypairs, creates a pact, joins both,
  funds each inbox with a plain `transfer_checked`, reconciles both deposits, then asserts
  `member_count = funded_count = 2`, `total_weight = 20 USDC`, a 20 USDC vault and drained inboxes.
  Every instruction comes from `@pact/client`; nothing hand-builds instruction data.
- `devnet:lifecycle` (§5.2) runs the same flow on the **real clock** (20 s join window, 90 s term, no
  warps), then `start_pact` → `accrue_yield` mid-term → `accrue_yield` at term end → `finalize_pact` →
  `claim_matured`, asserting exact payouts, a drained vault, floor-rounding dust only, and solvency.
- `devnet:ui` drives `apps/web/lib/pact/{actions,read}.ts` — the exact functions the buttons call —
  with two fresh keypairs: dashboard interest against the on-chain index, an early exit returning
  exactly the principal while the stayer's bonus grows, the voter card's cost (70% of the requester's
  interest, weighted by the viewer's principal), and the waiver paying principal + interest.
- `devnet:crank` creates a Demo Sprint pact and lets the crank take it to settlement.

Two operational notes: `Config` is a per-program singleton pinned to the seeded mint, so a fresh
environment needs its own program ID (or `PACT_MINT=<a mint you control>` plus a reset); and the devnet
wallet that owns the mint and the upgrade authority is *not* in this repo.

## Deploy on Vercel

The app deploys as-is (root directory `apps/web`, Vercel detects Next.js). A serverless runtime has no
writable disk and no long-lived process, so two things are configured through env vars instead: the
signing keys arrive as values, and the social data lives in Upstash Redis.

### Required environment variables

Names only — values never go in this repo. `NEXT_PUBLIC_*` are public by definition; every other name
is server-only and must **not** get a `NEXT_PUBLIC_` prefix.

| Variable | Needed for | Notes |
|---|---|---|
| `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY` | login, ramps | public |
| `NEXT_PUBLIC_SOLANA_RPC_URL` | browser reads | public |
| `NEXT_PUBLIC_PACT_PROGRAM_ID` | browser reads | public, defaults to the devnet program above |
| `POLLAR_SECRET_KEY` | Pollar server calls | server-only |
| `SOLANA_RPC_URL` | every server-side read/send | server-only; wins over the public one |
| `CLUSTER` | devnet gate | `devnet` |
| `SOLANA_KEYPAIR` | faucet mint authority + crank fee payer | base58 secret **or** 64-byte JSON array |
| `DRIP_KEYPAIR` | devnet SOL drip fee payer | optional; falls back to `SOLANA_KEYPAIR` |
| `UPSTASH_REDIS_REST_URL` | wall, cheers, nudge log, drip log | `https://<db>.upstash.io` |
| `UPSTASH_REDIS_REST_TOKEN` | same | the **REST** token, not the database password |

Local dev keeps using files: `SOLANA_KEYPAIR_PATH` / `DRIP_KEYPAIR_PATH` instead of the two `*_KEYPAIR`
values, and `.data/pact.json` instead of Upstash. Both are only fallbacks — on Vercel the file path
fails and `*_KEYPAIR` must be set.

### Upstash setup

1. Create a Redis database in the Upstash console (a free one is enough), in a region near the functions.
2. Copy **REST URL** and **REST TOKEN** from the database's *REST API* panel.
3. Add them as `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in Vercel, then redeploy — env
   changes only apply to a new deployment.
4. Nothing to migrate: the store creates its keys on first write. The layout is
   `pact:meta:<pact>`, `pact:profiles:<pact>`, `pact:cheers:<pact>`, `pact:notes:<pact>:<waiver>`,
   `pact:nudge:<pact>:<to>` and, for the drip, `drip:addr:<address>`, `drip:log`, `drip:ip:<ip>`.

If the pair is missing on Vercel, every social route answers `503` with a message naming the two
variables — not an empty 500.

### Add the domain to the Pollar dashboard

1. Vercel → Project → Settings → Domains: add the production domain and wait for it to verify.
2. Pollar dashboard → the app (same publishable key as `NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY`) → add the
   production domain under allowed origins/domains, e.g. `pact-inky-six.vercel.app` plus any custom
   domain. Also add the preview pattern if preview deploys should log in.
3. Pollar → the app's token settings → make sure the mock USDC mint above is enabled, or the sponsored
   transfer into the inbox has nowhere to go.
4. Redeploy after rotating keys so the browser picks up a new publishable key.

### Triggering the crank

`POST /api/crank` is bounded: one call does at most 4 instructions or ~25 s of work and returns
`{ ok, steps, truncated }`. `truncated: true` means work is left, so call it again. Two ways to drive it:

- **Vercel Cron** — add a `crons` entry in `apps/web/vercel.json` pointing at `/api/crank` once you know
  the pact addresses to advance (the route needs `{ "pact": "<address>" }` in the body, so a plain GET
  cron needs its own endpoint; this repo ships **no** schedule).
- **Locally:** `pnpm devnet:crank` runs the same `crankPact()` in a loop until the pact settles.

### Known limits of this deployment

- Every route is devnet-only on purpose; the faucet and crank refuse a mainnet genesis hash even if
  `CLUSTER` says devnet.
- The drip's once-per-address guarantee is atomic (`SET NX`). The per-IP and daily caps are counters and
  can be exceeded by a few under a simultaneous burst.
- Social writes still trust the wallet address the client sends (see limitations below); hosting does
  not change that.
- Serverless function duration caps the crank; long pacts need repeated calls, not one long run.

## The app

```bash
pnpm devnet:seed     # once: Config, mock USDC, funded yield source, demo pact
pnpm dev             # http://localhost:3000
```

Mobile-first, one column, tested at 390 px. The whole flow:

1. **Landing** (`/`) — what a pact is, the rules, and one call to action. No wallet needed.
2. **Start a pact** (`/new`) — Group Trip, Shared Milestone or 30-Day Discipline. The hidden
   **Demo Sprint** (90-second term, boosted rate) appears only with `/new?demo=1`.
3. **Invite** (`/pact/<address>`) — the plain-English rules card, the join button, then the fund card.
4. **Fund** — "Get test USDC" mints mock USDC on devnet, then "Deposit $X" moves it into your
   per-member inbox and reconciles it in one signature. A Pollar sponsored transfer + "confirm deposit"
   is offered when a Pollar key is configured (rung 3, below).
5. **Dashboard** — one dark card: your deposit as the big figure, interest ticking in emerald, the
   Group Bonus if you finish, a crimson time bar reading "Day 19 of 30", and everyone in the pact with
   avatar circles and status badges. Leaving early opens a confirmation that says plainly what you keep
   and what you give up.
6. **Pact Wall** — cheers (optimistic, rolled back on failure) with member names; a private nudge for
   anyone who has not deposited yet, during the join window only, one per day, never about money.
7. **Hardship** (`request_waiver`) — five reason tags (Medical, Family, Income, Housing, Other) and an
   optional private note. Other members get the voter card: the member's name, the tag, their interest,
   **the exact Group Bonus cost to that viewer**, "60% needed, 45% so far", Support / Not now, and a
   line making clear every stayer pays, not only the people who vote. "Not now" sends nothing. The
   requester sees pending / passed / expired.
8. **Maturity** — "Collect" pays principal + interest + Group Bonus.
9. **Recap** (`/recap/<address>`) — "N of M finished together", total saved, interest earned, Group
   Bonus, longest held, and a "Start your own pact" button. It never names a member or a reason. The
   `og:image` is rendered by `next/og` in the same style.

Every action has a pending state ("Confirming…"), a success message with the next step, and a human
sentence instead of a raw program error (`apps/web/lib/pact/errors.ts`).

## Design system and review tooling

`docs/brand.md` is the spec (tokens, contrast rules, type, shape, copy). `/design` renders every
primitive and every state — buttons, statuses, the three transaction states, the account gates, the
devnet SOL drip, the active-pact dashboard (active / open / matured), the Pact Wall (full, empty,
posting), both leave-early confirmations, the waiver request, voter card and status states, and two
recaps — so the whole UI can be reviewed without a live pact.

```bash
node apps/web/scripts/shot.mjs /design /recap/<pact>    # 390 and 1280 into .tmp/shots
node apps/web/scripts/brand-audit.mjs /design /new /pact/<pact> /recap/<pact>
node apps/web/scripts/browser-qa.mjs                    # needs a dev server on :3000
```

`brand-audit` fails on horizontal overflow, contrast below WCAG AA, a display face that is not Oswald
or a body face that is not Inter, and a wordmark that is not square.

## Crank, wall and recap

`crankPact()` in `apps/web/lib/pact/crank.ts` is the keeper: one pass reads the pact and the clock and
does whatever is due — `start_pact`, `accrue_yield` (always once more at term end, because
`finalize_pact` does not accrue), `finalize_pact`, then `claim_matured` for every funded member. None of
those instructions need a member signature, so the crank only pays fees. The same function backs
`POST /api/crank` (body `{ "pact": "<address>", "accrualGapSecs": 10 }`) and `pnpm devnet:crank`. On a
serverless deploy each pass is bounded — 4 instructions or ~25 s, whichever comes first — and returns
`truncated: true` when there is work left, so the next invocation continues where it stopped.

Waiver expiry needs no instruction — `vote_waiver` rejects late votes — so the crank reports
`expiredWaivers` and leaves them alone, and the voter card stops offering them.

The social layer is off-chain only: `apps/web/lib/social/store.ts` behind `/api/pacts/[pact]`
(title/emoji, display names, wall), `/cheers`, `/nudge` and `/waiver-notes`. It keeps the same shapes in
two places — Upstash Redis when `UPSTASH_REDIS_REST_URL`/`TOKEN` are set, else a local JSON file
(`.data/pact.json`, gitignored, atomic writes) — so `pnpm dev` and a Vercel deploy run the same code.
Writes are authorised by on-chain membership of the wallet address the client sends; no wallet
signature is verified server-side. That is listed as a limitation below.

## Pollar: capability boundary and the rung in use

**Fallback rung 3** of `AGENTS.md` 4.6. Evidence and the four spike answers: [docs/pollar-spike.md](docs/pollar-spike.md).

| Pollar does | Pollar does not |
|---|---|
| Seedless login (Google OAuth or emailed code) and a platform-managed Solana wallet | Sign an arbitrary Solana transaction from that embedded wallet |
| `sendPayment({chain:"SOLANA", destination, amount})` — a sponsored transfer that can target a PDA-owned token account | Accept a program ID, an account list or instruction data — the only Solana write body is `operation:"payment"` |
| Create the destination ATA idempotently, with the app's GAS wallet paying | Sponsor the fee of a transaction it did not build (no `feePayer`/`sponsor` flag, no co-sign endpoint) |
| Ramp UI for live apps (no corridors on devnet/testnet) | Verify a browser session server-side (DPoP-bound; only wallet ownership via `/v3/users`) |
| `signSolanaTransaction()` for an **external** Wallet Standard wallet | Sign our 11 instructions from any wallet |

Consequence: `join_pact`, `early_exit`, `request_waiver` and `vote_waiver` are signed by a Wallet
Standard wallet (Phantom/Solflare) and **the member pays that fee**. Pollar keeps onboarding, wallet
creation, test-USDC funding and the sponsored transfer into the member's inbox (pass the Member PDA as
`destination`; the app then calls `reconcile_deposit`).

So a fresh, zero-SOL wallet is not blocked by a sponsor but by a faucet, and the app ships a capped
devnet drip instead: `POST /api/drip` sends 0.05 SOL once per wallet (refused if the wallet already
holds 0.02 SOL), 5 per IP per hour, 100 per day, devnet-genesis only, and it refuses to hand out the
server wallet's last 1 SOL. The honest unlock for embedded signing is a **Solana allowlist of program
IDs and instructions on Pollar's side**; until that exists rung 3 stands.

## Browser wallet QA status

Full detail and the click-through checklist: [docs/qa-browser-wallet.md](docs/qa-browser-wallet.md).

- **Automated and passing:** LiteSVM program tests, `devnet:ui` (app action/read layer), `devnet:crank`
  (whole 90-second lifecycle), `browser-qa.mjs` (10 checks at 390 and 1280 with no wallet installed —
  routes, the gate, the hidden Demo Sprint, console errors), `brand-audit.mjs`.
- **Not run, needs a human:** connecting a real Wallet Standard wallet and signing `join_pact` or
  `early_exit`, and the Pollar sign-in plus sponsored transfer. This environment has no browser wallet
  extension and no interactive OAuth. Everything under those clicks is covered by `devnet:ui` and
  `devnet:crank` with real keypairs on devnet.

## Known limitations

- Mock yield source; the Demo Sprint uses a boosted rate. A real deployment would use a lending adapter.
- Deposits after `start_ts` strand in the inbox (the UI blocks them; `sweep_inbox` is post-hackathon).
- If a group misses the 80% threshold the reserve stays unpaid (`sweep_reserve` is post-MVP).
- A colluding group can use its own waivers, bounded only by `max_waivers`.
- SPL Token only — classic SPL Token, no Token-2022.
- The fiat ramp has no devnet corridors ([docs/pollar-spike.md](docs/pollar-spike.md), Q3); the devnet
  faucet stands in for it, and a demo should say so.
- Social writes trust the wallet address the client sends; no signature is verified server-side.
- The two-wallet browser click-through still needs a human with Phantom (above).
- Interest on the dashboard only moves when a real on-chain reading lands; it is never extrapolated.

## State of the build (Batch 8)

- [x] Program, math and guards green: `cargo test -p pact` — 30 tests pass.
- [x] Program deployed to devnet; addresses above; `Config`, mint, demo pact open in Explorer.
- [x] 90-second Demo Sprint runs end to end on devnet with no member signature after funding.
- [x] App: create → join → fund → dashboard → early exit → waiver → maturity → recap.
- [x] `/design` fixtures for every screen state; brand audit clean at 390 and 1280.
- [x] `tsc`, `eslint` and `next build` clean; browser QA 10/10.
- [x] README has the idea, the flow, the Pollar boundary and rung, addresses, setup (with the pnpm
      pin), the limitations, and the QA status.
- [x] No secrets or keypairs in the working tree or in git history (`git ls-files` has no `.env*`
      other than `.env.example`, no `*keypair*`/`id.json`, and a full-history diff scan finds no
      private-key material).
