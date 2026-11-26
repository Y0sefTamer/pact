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

## Pollar integration (Batch 0 result)

**Fallback rung 3** of `AGENTS.md` 4.6. Pollar's embedded Solana wallet signs transfers and lets the
app pay the fee (a sponsored transfer into a program PDA was proven on devnet), but it has no path to
sign arbitrary Anchor instructions. So program calls are signed by a Wallet Standard wallet
(Phantom/Solflare), while Pollar handles onboarding, wallet creation, funding and the transfer into a
member's inbox account. Full evidence and the four spike answers: [docs/pollar-spike.md](docs/pollar-spike.md).
