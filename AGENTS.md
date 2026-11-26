# AGENTS.md: Pact (Group Commitment Savings on Solana)

> Read this file fully before touching any file. It overrides your default habits.
> Timeline: **48-hour hackathon sprint.** Speed and verified progress beat elegance.

---

## 1. Project Overview & 48-Hour Rules

**Pact** is a group commitment-savings DeFi protocol. Friends lock USDC toward a shared end date.
- Principal is **never** penalized.
- Early exiters forfeit only **accrued yield**: 70% goes to stayers through a bonus index, 30% to a protocol reserve.
- If at least 80% of members reach maturity, the reserve pays a **group completion bonus**.
- A member in hardship can request a **waiver**. Peers vote (support-only, stake-weighted). If quorum passes, the member exits **without forfeiting** yield, and stayers absorb the cost.

**Stack:** Anchor (Rust, **SPL Token only**) · Next.js App Router + TypeScript + Tailwind · Pollar SDK (`@pollar/react`, `@pollar/core`) · LiteSVM tests · Codama-generated client · `@solana/kit`.

### Hard rules
1. **Scope is frozen.** Build only what is in this file. If an idea is not here, write it under `docs/post-hackathon.md` and move on.
2. **Vertical slices only.** Every batch ends with something that runs and is verified. No half-finished layers.
3. **No AI-agent features.** Pact is human-driven and deterministic. No agent wallets, no AI trading, no LLM calls in the product. (You are a coding assistant, not a product feature.)
4. **No refactors** unless a test or build is blocked. No renaming sweeps, no abstraction layers, no "cleanup" batches.
5. **Verify before you claim.** Never say "done" without running the check in the batch's Done Criteria and quoting the result.
6. **Stop and ask** if a requirement conflicts with this file, or if a Pollar capability turns out not to work as assumed. Do not silently invent a workaround beyond the fallback ladder in section 4.6.
7. **Commit at the end of every batch** (`batch-N: <summary>`), only when its Done Criteria pass.
8. **Devnet only.** Never touch mainnet. Never commit keypairs, `.env*`, or API secrets.

### Default cut list (drop in this order if time runs out)
1. Backer top-up UI → 2. Nudges → 3. OG image polish → 4. Cheers animations → 5. Group completion bonus UI (keep the on-chain logic if tests pass).

**Never cut:** create → join → fund → exit → maturity → claim, the waiver flow, and the 2-minute demo path.

---

## 2. Skill Routing Matrix

At session start, run `npx skills list` and confirm the Solana skills are installed:
`npx skills add https://github.com/solana-foundation/solana-dev-skill`.
If a skill named below is missing, say so once, then proceed using official Solana/Anchor docs. Do not guess APIs from memory.

**Rule: consult the matching skill BEFORE writing or editing a file in that layer, and again when debugging.**

### 2.1 Anchor & runtime layer

| Trigger | Skill to load |
|---|---|
| Editing anything under `programs/pact/`, designing PDAs, CPIs, rent, compute budget, clock/time logic | **Solana Runtime Concepts** |
| Any token account, mint, ATA, `transfer_checked`, authority, or vault logic | **Tokens**. Use **SPL Token only**. Never Token-2022 extensions, `token_interface`, or Token-2022 program IDs. |
| Choosing or changing Anchor, Solana CLI, Rust, `@solana/kit`, or `litesvm` versions | **Version Compatibility Matrix**. Pin versions in Batch 1 and record them in `README.md`. |
| Any build, deploy, or runtime error (`AccountNotInitialized`, seed mismatch, `0x1771`, CU limit, etc.) | **Common Errors & Solutions**, before attempting a fix. |

### 2.2 Testing & security gate

| Trigger | Skill to load |
|---|---|
| Writing or changing any test | **Testing Strategy**. Use **LiteSVM** (not `solana-test-validator`) for all program tests. |
| Finishing any instruction | **Security Checklist**: PDA seed and bump validation, signer checks, owner checks, checked math, account substitution, re-initialization. |

### 2.3 Client, SDK & payments layer

| Trigger | Skill to load |
|---|---|
| Building wallet connection, tx building, RPC calls in the app | **Frontend with Solana Kit**. Use `@solana/kit`, `@solana/kit-plugin-wallet`, `@solana/react`. |
| After any program interface change (accounts or instructions) | **IDL & Client Code Generation**. Regenerate the **Codama** client in `packages/client`. Never hand-write instruction builders. |
| Any code that crosses between Kit types and web3.js types (e.g. a library that demands `PublicKey` or `Transaction`) | **Kit ↔ web3.js Interop**. Keep conversions in **one file**: `apps/web/lib/solana/interop.ts`. Do not write new web3.js v1 patterns anywhere else. |
| Funding flow, stablecoin send/receive, checkout-style UX | **Payments & Commerce** |
| Pollar cannot sponsor our program calls and a separate fee-payer is needed | **Kora** (gasless fallback). Use it only after the Batch 0 spike proves the primary path fails. |
| Server-side crank or relayer signing | **Solana Keychain**. Never put a raw secret key in code, env files committed to git, or client bundles. |
| Fetching balances, account data, slot/time, token accounts quickly | **rpc-quick-lookups** |

### 2.4 Frontend UI/UX layer

Before any UI work, load the installed frontend/Next.js skill (e.g. `frontend-design` and any Next.js / React best-practices skill listed by `npx skills list`). Apply the rules in section 4.7.

---

## 3. Fast-Batch Execution Protocol

Work in **8 batches**, strictly in order. Each is sized at 1–3 hours. At the start of each batch, state in one line what you will build. At the end, run the Done Criteria and report pass/fail with output. Do not start the next batch on a fail.

### Batch 0: Pollar spike + repo scaffold (go/no-go gate)
**Build:** Monorepo (`programs/pact`, `packages/client`, `apps/web`). A throwaway page: Pollar login → show the Solana wallet address → sponsored USDC transfer into a PDA-owned token account on devnet. Probe four questions:
1. Can the Pollar embedded Solana wallet sign one of **our** Anchor instructions, with a **separate fee payer**?
2. Can a sponsored transfer target a PDA token account, with our mint enabled in the Pollar app?
3. Does the ramp run on devnet/testnet, or is it sandbox-only?
4. Can the backend verify a Pollar session?

**Done:** A 20-second recorded clip or log showing login → sponsored transfer into a PDA token account. The answers to questions 1–4 are written in `docs/pollar-spike.md`. **If 1 fails, apply the fallback ladder in 4.6 before moving on.**

### Batch 1: Program skeleton + math core
**Build:** Anchor workspace pinned per the Version Compatibility Matrix. `Config`, `Pact`, `Member` accounts. Instructions `init_config`, `create_pact`, `join_pact`. A pure Rust `math` module implementing `accrue()` and `owed()` with unit tests, no runtime needed.

**Done:** `anchor build` succeeds. `cargo test` for the math module passes: floor rounding, zero total weight (no divide-by-zero), and the pro-rata scale-down when the yield source runs low.

### Batch 2: Happy path on-chain (LiteSVM)
**Build:** `reconcile_deposit`, `start_pact`, `accrue_yield`, `finalize_pact`, `claim_matured`. LiteSVM harness with a helper that **warps the clock**.

**Done:** One LiteSVM test: 3 members join → fund inboxes → `reconcile_deposit` → `start_pact` → warp 90 seconds → `accrue_yield` → `finalize_pact` → everyone claims. Payouts equal principal + expected yield, and vault + reserve drain consistently (see the solvency check in section 5).

### Batch 3: Early exit and forfeit split
**Build:** `early_exit` (Open-phase refund and Active-phase forfeit).

**Done:** LiteSVM tests pass for: refund of exact principal before start; exit returns exactly principal; forfeit splits 70/30 within dust ≤ N units (N = member count); last remaining member exiting sends 100% of the forfeit to the reserve; the sybil pair loses 30% of the forfeit per cycle; double exit fails.

### Batch 4: Waiver
**Build:** `request_waiver(reason)`, `vote_waiver` (auto-executes at quorum). `WaiverRequest`, `WaiverVote`.

**Done:** LiteSVM tests pass for: quorum met → exit pays principal + F and stayers' bonus equals the forfeit scenario minus the 0.7F; double vote fails (PDA uniqueness); requester cannot vote; second request by the same member fails; request beyond `max_waivers` fails; vote after expiry fails; waived members count as completed in the 80% check (4 of 5 passes, 3 of 5 fails).

### Batch 5: Deploy + client generation
**Build:** Deploy to devnet. Run Codama to generate `packages/client`. A devnet seed script that creates `Config`, a mock USDC mint, a funded `yield_src`, and one demo pact. Record all addresses in `README.md`.

**Done:** Program ID, Config PDA, mint, and demo pact are in `README.md` and open correctly in a devnet explorer. A script using only the generated client completes a full create → join → reconcile on devnet.

### Batch 6: Frontend core flow
**Build:** Pollar provider and login. Template picker → `create_pact`. Invite page with the plain-English rules card. Join, then fund (ramp → sponsored transfer → `reconcile_deposit`). Dashboard (principal, interest, bonus, countdown). Early exit. Waiver request and voter card with the cost line.

**Done:** Two fresh accounts complete join → fund → dashboard on devnet in the browser. Early exit works end to end. A waiver request is visible to the other member, who can vote it through. Every action shows a loading state, a success state, and a human-readable error.

### Batch 7: Crank, social layer, recap
**Build:** Crank/relayer service (`start_pact`, `accrue_yield`, `finalize_pact`, `claim_matured`) signed via Solana Keychain. API routes + DB for `pact_meta`, `member_profile`, `cheers`, `waiver_notes`. Cheers and the Pact Wall. Nudges for unfunded members in the join window only. Backer top-up (plain transfer to the reserve). `/recap/[pact]` with a `@vercel/og` image.

**Done:** Crank advances a Demo Sprint pact to Matured and pays members with no member signing. Cheers appear on the wall. The recap link renders and its OG image loads.

### Batch 8: Final verification & README
**Build:** Complete `README.md` (product idea, user flow, **exact Pollar integration & fallback rung**, deployment addresses, setup steps, and known limitations from section 4.9). Ensure the hidden **Demo Sprint** template (`?demo=1` or secret toggle) works cleanly end-to-end on devnet.

**Done:** `README.md` contains all devnet addresses and setup commands, a clean build/lint passes with zero errors, the 90-second Demo Sprint flow runs cleanly on devnet, and no secrets or keypairs exist in git history.

---

## 4. Architecture & Invariants Guardrails

### 4.1 Constants and math
```
SCALE = 1e12 (u128)    BPS = 10_000    STAYER_SHARE_BPS = 7000
amounts: u64 base units (6 decimals); indices: u128; floor rounding; ALL math checked

accrue():
  dt    = min(now, term_end) - last_accrual_ts
  gross = total_weight * yield_rate * dt / SCALE
  skim  = gross * reserve_skim_bps / BPS          # 10% of base yield → reserve
  to_index = gross - skim
  if gross > yield_src.amount: scale gross, skim, to_index down pro rata
  if total_weight > 0: yield_index += to_index * SCALE / total_weight
  transfer to_index → vault, skim → reserve
  last_accrual_ts = min(now, term_end)

owed(m) = principal * yield_index / SCALE + principal * bonus_index / SCALE   # F
early exit: pay principal; stayers_cut = 0.7F stays in vault; 0.3F vault → reserve
  if remaining_weight > 0: bonus_index += stayers_cut * SCALE / remaining_weight
  else: all of F → reserve
waiver exit: pay principal + F; cost to stayers = 0.7F of what a forfeit would have redistributed
completion_met = (funded_count + waived_count) * BPS >= start_count * completion_bps
```
Weight = principal. All locks share one `term_end`. Deposits close at `start_ts`. Exit before start is free (owed is 0 by math).

### 4.2 Accounts and PDA seeds (frozen)

| Account | Seeds | Key fields |
|---|---|---|
| `Config` | `["config"]` | authority, mint, yield_src, bump |
| `Pact` | `["pact", creator, pact_id_le]` | creator, pact_id, mint, template u8, start_ts, term_end, last_accrual_ts, min_deposit, min/max_members, yield_rate, reserve_skim_bps, quorum_bps, completion_bps, waiver_vote_secs, max_waivers, status (Open/Active/Matured), member_count, funded_count, start_count, waived_count, total_weight, yield_index u128, bonus_index u128, completion_met, completion_pool, completion_weight, bumps |
| `Member` | `["member", pact, owner]` | pact, owner, principal, status (Joined/Funded/Exited/Waived/Claimed), joined_at, left_at, bumps |
| `WaiverRequest` | `["waiver", member]` | pact, member, owner, reason u8, created_at, expires_at, eligible_weight, yes_weight, executed, bump |
| `WaiverVote` | `["vote", waiver, voter_member]` | waiver, voter, weight, bump |

**Token accounts** (authority = the Pact PDA unless noted): `vault ["vault", pact]`, `reserve ["reserve", pact]`, `inbox ["inbox", member]`, mock `yield_src ["yield_src"]` (authority = Config PDA, funded by a plain transfer).

### 4.3 Instructions (frozen: 11)

| Instruction | Who signs | Key guards |
|---|---|---|
| `init_config` | authority | One-time |
| `create_pact` | creator + fee_payer | bps ≤ 10000, `term_end > start_ts` |
| `join_pact` | member_owner + fee_payer | Open, `now < start_ts`, `member_count < max`. Creates Member + inbox |
| `reconcile_deposit` | none | Open only. Moves the full inbox balance to the vault. Funded once principal ≥ min_deposit |
| `start_pact` | none | `now ≥ start_ts`, `funded_count ≥ min_members` |
| `accrue_yield` | none | Active |
| `early_exit` | member_owner + fee_payer | Open → refund; Active and `now < term_end` → forfeit split |
| `request_waiver` | member_owner + fee_payer | Active, `waived_count < max_waivers`, one per member via PDA |
| `vote_waiver` | voter + fee_payer | Voter Funded, not the requester, before expiry; executes at quorum |
| `finalize_pact` | none | Active, `now ≥ term_end` |
| `claim_matured` | none | Matured, member Funded. Pays principal + yield + bonus + completion share |

After `join_pact`, a member who signs nothing is still paid at maturity. Only `join_pact`, `early_exit`, `request_waiver` and `vote_waiver` need the member's signature. Every member-signed instruction takes **separate `member_owner` and `fee_payer` signers**. They can be the same key (fallback) or a relayer (happy path).

Do not add instructions. Stretch only if everything else is done: `back_member`, `release_pledge`, `sweep_reserve`.

### 4.4 Token rules (SPL Token only)
- Use the classic SPL Token program ID only. No Token-2022, no `token_interface`.
- Always `transfer_checked` with the mint and decimals.
- Validate every token account's `mint`, `owner`/authority, and PDA address against seeds. Never trust a passed-in token account.
- PDA authority signs via `CpiContext::new_with_signer` with stored bumps. Never recompute bumps in a hot path if a stored bump exists.

### 4.5 Transfer-then-reconcile inbox pattern
- Each member has a PDA-owned **inbox token account**. The user (or Pollar) sends a plain, sponsored USDC transfer to it.
- `reconcile_deposit` is **permissionless**. It moves the inbox balance into the vault and credits **that specific member**. Because inboxes are per-member, no one can claim someone else's deposit.
- Deposits after `start_ts` are stranded. The **UI must block them** (limitation: `sweep_inbox` is post-hackathon).
- The frontend must call `reconcile_deposit` right after the transfer confirms, and the crank retries it as a backup.

### 4.6 Pollar boundary and fallback ladder
Pollar handles: seedless login, wallets, ramps, sponsored token transfers, local cash-out. It is **not** part of program logic.

Sponsorship of arbitrary program instructions is **unverified**. Use the Batch 0 result and apply this ladder, in order:
1. Pollar signs our instructions and sponsors fees → use it.
2. Pollar wallet signs, but not the fees → **devnet SOL drip** from the backend to new wallets, or a relayer fee payer through **Kora** / the backend (signed via Solana Keychain).
3. Pollar wallet cannot sign program calls → use the Wallet Standard adapter (Phantom/Solflare) for program calls and keep Pollar for onboarding, ramps and transfers.

Record which rung is in use in `README.md`, in plain words.

### 4.7 On-chain vs off-chain boundary

| On-chain only | Off-chain only |
|---|---|
| Custody, principal, member status | Pact titles, emoji, display names, avatars |
| Yield/bonus indices, forfeit split | Template presets → params resolution |
| Waiver request, reason tag (`u8`), votes, quorum | Free-text waiver notes (members only) |
| Completion check, bonus pool, payouts | Cheers, nudges, the Pact Wall, notifications |
| | Cost-of-support math (display), rules card, recap page, OG image |
| | Backer names and notes |

**Never on-chain:** names, chat, cheers, free-text reasons, any PII. **Never in the UI:** raw BPS, index values, `SCALE`, PDA addresses (except in an optional "details" drawer).

**Goal templates** are frontend presets that resolve into `CreatePactParams`. The program stores only `template: u8`.

| Template | Join window | Quorum | Max waivers | Members |
|---|---|---|---|---|
| Group Trip | 7 days | 60% | 1 | 2–8 |
| Shared Milestone | 7 days | 60% | 1 | 2–10 |
| 30-Day Discipline | 3 days | 50% | 1 | 2–6 |
| Demo Sprint (hidden) | 20 seconds | 50% | 1 | 2–4, 90-second term, boosted yield rate |

### 4.8 Frontend UI/UX rules
- **Consumer fintech, not crypto-native.** Plain-English labels: "interest" not "yield index," "your share of the group bonus" not "bonus index." Example rules card: *"Add $50 by Dec 1. If you leave early you keep every dollar you put in, but lose the interest you've earned."*
- **Mobile-first**, single column, thumb-reachable primary buttons, tested at a 390px viewport.
- **Every transaction has three visible states:** pending (disabled button + spinner + "Confirming…"), success (confirmation + next step), failure (human message, never a raw program error; map errors in one lookup file).
- **Optimistic UI** for cheers and nudges only. Never for money movement or balances.
- **Waiver voter card** must show: the member's name, the reason tag, their interest so far, the **exact bonus cost to the viewer**, quorum progress ("60% needed, 45% so far"), and the buttons **Support** / **Not now**. "Not now" sends nothing. Show that the cost applies to all stayers.
- **Nudges** only to unfunded members during the join window, from a fixed friendly template, never mentioning dollars, max one per recipient per day.
- **Recap card** (`/recap/[pact]`) shows: members completed out of total, total saved, interest earned, group bonus, longest-held days, "N member(s) were supported by the group." Do **not** show waiver names or reasons by default. CTA: "Start your own pact." Use `@vercel/og` for the preview image.
- Accessibility basics: contrast, focus states, no color-only status.

### 4.9 Known limitations (copy into README)
- Mock yield source; boosted rate in Demo Sprint; mainnet would use a lending adapter.
- Deposits after `start_ts` strand in the inbox (UI-blocked).
- If a group misses the 80% threshold, the reserve stays unpaid (`sweep_reserve` is post-MVP).
- A colluding group can use its own waivers, bounded only by `max_waivers`.
- SPL Token only.
- Ramp may be sandboxed on devnet (say so in the demo if true).

---

## 5. Testing & Demo Readiness Rules

### 5.1 LiteSVM test requirements (all must pass before Batch 5 deploy)
Use LiteSVM with clock warp (set the `Clock` sysvar). Do not use sleeps. Consult **Testing Strategy** first.

| Test | Assertion |
|---|---|
| Happy path 90s | 3 members; payouts = principal + expected yield |
| Early exit | Returns exactly principal; Open-phase refund exact |
| Forfeit split | 70/30 within dust ≤ member count units |
| Last-member exit | Whole forfeit goes to the reserve |
| Sybil pair | Loses 30% of the forfeit per cycle; bonus doesn't exceed the cap implied by math |
| Waiver | Quorum met → principal + F paid; stayers' bonus = forfeit scenario − 0.7F |
| Waiver failures | Double vote, self-vote, second request, over `max_waivers`, expired vote, vote after exit |
| Completion | 4 of 5 passes; 3 of 5 fails; waived members count as completed |
| Deposit guards | Reconcile after start fails; inbox of another member can't be credited |
| Security | Wrong PDA, wrong mint, wrong signer, re-initialization: all rejected |
| **Solvency invariant** | After every scenario: total paid out ≤ vault + reserve + yield actually transferred. Run it as a helper at the end of **every** test |

### 5.2 Devnet verification
- Deploy once Batches 1–4 are green. Record the program ID, Config PDA and mint in `README.md`.
- Re-run the Batch 2 happy path **on devnet** with the generated client (the real clock, 90-second term) before touching the frontend flow.
- If a test passes in LiteSVM and fails on devnet, load **Common Errors & Solutions** and fix the cause. Don't patch tests to match.

### 5.3 Final code gate before handoff
- [ ] All LiteSVM tests green, including the solvency invariant.
- [ ] Program deployed to devnet, addresses in `README.md`.
- [ ] Clean end-to-end run of the 90-second Demo Sprint flow on devnet with fresh accounts.
- [ ] `README.md`: product idea, user flow, exact Pollar integration (which fallback rung), limitations, setup steps, deployment addresses.
- [ ] No secrets or keypairs in git history.
