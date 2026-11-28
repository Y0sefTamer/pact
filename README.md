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

## Pollar integration (Batch 0 result)

**Fallback rung 3** of `AGENTS.md` 4.6. Pollar's embedded Solana wallet signs transfers and lets the
app pay the fee (a sponsored transfer into a program PDA was proven on devnet), but it has no path to
sign arbitrary Anchor instructions. So program calls are signed by a Wallet Standard wallet
(Phantom/Solflare), while Pollar handles onboarding, wallet creation, funding and the transfer into a
member's inbox account. Full evidence and the four spike answers: [docs/pollar-spike.md](docs/pollar-spike.md).
