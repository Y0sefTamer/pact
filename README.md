# Pact

Group commitment savings on Solana. Friends lock USDC toward a shared end date; principal is
never penalized, early exiters forfeit only accrued yield (70% to stayers, 30% to the reserve),
and a group that reaches 80% completion earns a reserve-funded group bonus.

Full product docs, setup steps, deployment addresses and the exact Pollar integration land in
Batch 8 (`AGENTS.md` section 3).

## Repo shape

```
programs/pact      Anchor program (Batch 1+)
packages/client    Codama-generated client (Batch 5)
apps/web           Next.js App Router app
docs/              spike notes and post-hackathon ideas
```

## Toolchain (pinned in Batch 1)

| Piece | Version |
|---|---|
| Anchor CLI | 0.32.1 |
| `anchor-lang` / `anchor-spl` | 0.32.3 (pinned with `=`, `Cargo.lock` committed) |
| Solana CLI | 3.1.14 (Agave), platform-tools v1.52 (SBF rustc 1.89.0) |
| Host Rust | 1.98.1 |
| Node.js / pnpm | 24.10.0 / 10.20.0 |
| Next.js / React | 16.4.6 / 19.3.0 |
| Pollar SDK | `@pollar/react` 0.12.0 + `@pollar/core` 0.12.0 |
| Program ID (devnet) | `jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw` |

Build and math tests:

```bash
CARGO_HOME="$PWD/.cache/cargo" anchor build   # writes target/deploy/pact.so
CARGO_HOME="$PWD/.cache/cargo" cargo test -p pact
```

The LiteSVM tests load `target/deploy/pact.so`, so `anchor build` must run first. They drive real
transactions against an in-process VM and move time by rewriting the `Clock` sysvar (no sleeps).

`SCALE = 1e12`, `BPS = 10_000`, `STAYER_SHARE_BPS = 7_000`; amounts are `u64` base units, indices `u128`, all math checked.

## Devnet deployment (Batch 5)

The program is deployed to devnet behind the upgradeable loader and the seed below created the
singleton `Config`, a 6-decimal mock USDC mint, a funded yield source and one demo pact. All of it is
public; the machine-readable copy of this table is `scripts/devnet/devnet.json`, and
`pnpm devnet:seed` re-prints it.

| Thing | Address |
|---|---|
| Program | [`jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw`](https://explorer.solana.com/address/jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw?cluster=devnet) |
| ProgramData | [`7V4fR1x9hKM6e36dBfPyERYsfTCA36djPMTpMjaMFvvh`](https://explorer.solana.com/address/7V4fR1x9hKM6e36dBfPyERYsfTCA36djPMTpMjaMFvvh?cluster=devnet) |
| `Config` PDA | [`JE9JcFcqFsabwaX9WLpsCu5JEHxn9mAJ9jmF1BDHnBcc`](https://explorer.solana.com/address/JE9JcFcqFsabwaX9WLpsCu5JEHxn9mAJ9jmF1BDHnBcc?cluster=devnet) |
| Mock USDC mint (`pUSDC`, 6 dp) | [`Bqhfm26BKzE77UwHyjUsNvtW6e73T3qf25u6yfHFVkjG`](https://explorer.solana.com/address/Bqhfm26BKzE77UwHyjUsNvtW6e73T3qf25u6yfHFVkjG?cluster=devnet) |
| Yield source token account (5,000 USDC, owned by `Config`) | [`6XCqd86EZ91xNUAxsfSPE7Pb38RyYYKn5BaEWwgKozpA`](https://explorer.solana.com/address/6XCqd86EZ91xNUAxsfSPE7Pb38RyYYKn5BaEWwgKozpA?cluster=devnet) |
| Demo pact (`pact_id 1`, Group Trip, Open) | [`DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo`](https://explorer.solana.com/address/DS5dyCnMH8mWDBdXMkjaRnkqMxYUxbAgK9BqSoxzjyXo?cluster=devnet) |
| Demo vault | [`7NqDEe8QJTtmDse7DYFdCyNQR9pDr5daD35cBR5kUX3s`](https://explorer.solana.com/address/7NqDEe8QJTtmDse7DYFdCyNQR9pDr5daD35cBR5kUX3s?cluster=devnet) |
| Demo reserve | [`97fJgadMzTiV51sxz5wKEEvEccdh3FN56WL14UG86vKF`](https://explorer.solana.com/address/97fJgadMzTiV51sxz5wKEEvEccdh3FN56WL14UG86vKF?cluster=devnet) |

Deploy authority (devnet only, public key): `24pcA3uaDXbcvcHyoeK86vhuruqnbESobwf6FLFvDwbo`.

```bash
CARGO_HOME="$PWD/.cache/cargo" anchor build   # writes target/deploy/pact.so + target/idl/pact.json
pnpm client:generate                          # Codama: IDL -> packages/client/src/generated
pnpm devnet:seed                              # Config + mock USDC + funded yield_src + demo pact
pnpm devnet:check                             # create -> join -> reconcile with the generated client
pnpm devnet:lifecycle                         # the same pact through start -> accrue -> finalize -> claim
pnpm devnet:ui                                # the app's own action/read code, driven on devnet
pnpm devnet:crank                             # permissionless crank: start -> accrue -> finalize -> claim
```

`pnpm devnet:check` is the Batch 5 proof: it generates two throwaway member keypairs, creates a pact,
joins both members, funds each inbox with a plain `transfer_checked`, reconciles both deposits, then
asserts `member_count = funded_count = 2`, `total_weight = 20 USDC`, a 20 USDC vault and drained
inboxes. Every program instruction in it comes from `@pact/client`; nothing hand-builds instruction
data.

`pnpm devnet:lifecycle` is the §5.2 check: the same flow on the **real clock** (20 s join window, 90 s
term, no warps), then `start_pact` → `accrue_yield` mid-term → `accrue_yield` at term end →
`finalize_pact` → `claim_matured` for both members. It asserts the exact payouts from the on-chain
index, that the vault drains to zero, that only floor-rounding dust stays in the reserve, and the
solvency invariant (paid out ≤ principal + yield transferred + reserve).

Two operational notes: `Config` is a per-program singleton pinned to the seeded mint, so a fresh
environment needs its own program ID (or `PACT_MINT=<a mint you control>` plus a reset); and the devnet
wallet that owns the mint and the upgrade authority is *not* in this repo.

## The app (Batch 6)

```bash
pnpm devnet:seed        # once: Config, mock USDC, funded yield source, demo pact
pnpm dev                # http://localhost:3000
```

The flow is one column, mobile-first:

1. **Landing** - connect a wallet (Wallet Standard) and, optionally, continue with Google through
   Pollar for the seedless path.
2. **Start a pact** - pick Group Trip, Shared Milestone or 30-Day Discipline (Demo Sprint appears only
   with `?demo=1`), then sign `create_pact`.
3. **Invite page** (`/pact/<address>`) - the plain-English rules card, the join button, and once you
   join, the funding card.
4. **Fund** - "Get test USDC" mints mock USDC to your wallet (devnet), then "Add my money" moves it
   into your per-member inbox and reconciles it in one signature. A Pollar sponsored transfer +
   "confirm deposit" is offered too. The ramp itself has no devnet corridors, so the faucet stands in.
5. **Dashboard** - your deposit, interest so far, the bonus you keep if the group finishes, the total
   at the end date, and a live countdown. Early exit shows the exact interest you'd give up before it
   signs anything.
6. **Hardship** - request a waiver with a reason tag; other members see the voter card with the
   requester's interest, the exact bonus cost to *them*, "50% needed, x% so far", and
   Support / Not now ("Not now" sends nothing).
7. **At maturity** - Collect pays out principal + interest + bonus.

Every action renders a pending state ("Confirming…"), a success message with the next step, and a
human sentence instead of a raw program error (`apps/web/lib/pact/errors.ts`).

The transaction and read logic lives in `apps/web/lib/pact/{actions,read}.ts`, framework-free, so
`pnpm devnet:ui` drives the exact functions the buttons call, with two fresh keypairs standing in for
two wallets. It asserts that dashboard interest matches the on-chain index, that an early exit returns
exactly the principal while the stayer's bonus grows from the forfeit, that the waiver card's cost is
70% of the requester's interest weighted by the viewer's principal, and that the waiver pays principal
+ interest while the stayer keeps their interest and gives up exactly that bonus.

**Known gap:** the final two-wallet click-through in a real browser (Phantom A + Phantom B) has to be
done by hand; this environment has no browser wallet. Everything below the clicks is covered by
`devnet:ui`.

## Crank, wall and recap (Batch 7)

`crankPact()` in `apps/web/lib/pact/crank.ts` is the keeper: one pass reads the pact and the clock and
does whatever is due — `start_pact`, `accrue_yield` (always once more at term end, because
`finalize_pact` does not accrue), `finalize_pact`, then `claim_matured` for every funded member. None
of those instructions need a member signature, so the crank only pays fees. The same function backs
`POST /api/crank` (body `{ "pact": "<address>" }`) and `pnpm devnet:crank`, which drives a Demo Sprint
pact to settlement and asserts the completion pool, exact payouts, a drained vault and rounding dust.

Waiver expiry needs no instruction — `vote_waiver` rejects late votes — so an expired request is
reported by the crank (`expiredWaivers`) and left alone, and the voter card stops offering it.

The social layer is off-chain only: a JSON store (`.data/pact.json`, gitignored, atomic writes) behind
`/api/pacts/[pact]` (title/emoji + display names + wall), `/cheers`, `/nudge` and `/waiver-notes`.
Writes are authorised by on-chain membership of the wallet address the client sends; no wallet
signature is verified server-side, which is fine for a devnet demo and noted as a limitation.
Nudges only reach unfunded members while the join window is open, once per recipient per day, with a
fixed friendly message. The wall and a "Add $5 to the group bonus" backer button (a plain transfer to
the reserve) live on the pact page, and `/recap/[pact]` renders the shareable recap with an
`opengraph-image` rendered by `next/og`.

## Pollar integration (Batch 0 result)

**Fallback rung 3** of `AGENTS.md` 4.6. Pollar's embedded Solana wallet signs transfers and lets the
app pay the fee (a sponsored transfer into a program PDA was proven on devnet), but it has no path to
sign arbitrary Anchor instructions. So program calls are signed by a Wallet Standard wallet
(Phantom/Solflare), while Pollar handles onboarding, wallet creation, funding and the transfer into a
member's inbox account. Full evidence and the four spike answers: [docs/pollar-spike.md](docs/pollar-spike.md).

Confirmed with the Pollar team on 2026-11-28: Pollar's embedded Solana wallets sign only the
transactions Pollar builds (transfers, swaps, Earn positions, bridges). Pact's own instructions are
signed by a Wallet Standard wallet and the network fee for them is paid by the member, not sponsored.
To keep that from becoming a wall for a fresh wallet, the app ships a capped devnet SOL drip -
`POST /api/drip` sends 0.05 SOL (once per wallet, 5 per IP per hour, 100 per day, devnet only, and
only while our drip wallet holds at least 1 SOL), which removes the manual faucet step. A Solana
allowlist of program IDs and instructions on Pollar's side is what would let embedded wallets sign
these calls; until then rung 3 stands.

## Known limitations (Batch 7 state)

- Mock yield source; boosted rate in Demo Sprint. A real deployment would use a lending adapter.
- Deposits after `start_ts` strand in the inbox (the UI blocks them).
- If a group misses the 80% threshold the reserve stays unpaid (`sweep_reserve` is post-MVP).
- A colluding group can use its own waivers, bounded only by `max_waivers`.
- SPL Token only.
- The fiat ramp has no devnet corridors (docs/pollar-spike.md, Q3); the devnet faucet stands in.
- Social writes trust the wallet address the client sends; no signature is verified server-side.
- The two-wallet browser click-through still needs a human with Phantom; the on-chain paths are covered
  by `devnet:ui` and `devnet:crank`.
