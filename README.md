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
