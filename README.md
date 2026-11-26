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

## Pollar integration (Batch 0 result)

**Fallback rung 3** of `AGENTS.md` 4.6. Pollar's embedded Solana wallet signs transfers and lets the
app pay the fee (a sponsored transfer into a program PDA was proven on devnet), but it has no path to
sign arbitrary Anchor instructions. So program calls are signed by a Wallet Standard wallet
(Phantom/Solflare), while Pollar handles onboarding, wallet creation, funding and the transfer into a
member's inbox account. Full evidence and the four spike answers: [docs/pollar-spike.md](docs/pollar-spike.md).
