// Permissionless crank: one pass over a pact, doing whatever the clock allows.
//
// Every instruction here is permissionless on-chain (`start_pact`,
// `accrue_yield`, `finalize_pact`, `claim_matured`), so the crank signs nothing
// on behalf of members - it only pays fees. The same function backs the devnet
// keeper script and the `/api/crank` route (AGENTS Batch 7).
import type { Address, TransactionSigner } from "@solana/kit";
import {
  getAccrueYieldInstructionAsync,
  getClaimMaturedInstructionAsync,
  getFinalizePactInstructionAsync,
  getStartPactInstruction,
} from "@pact/client";
import { ensureTokenAccount, sendInstructions } from "./actions.ts";
import { loadPact, type Rpc } from "./read.ts";

export interface CrankContext {
  rpc: Rpc;
  signer: TransactionSigner;
}

export type CrankAction = "start_pact" | "accrue_yield" | "finalize_pact" | "claim_matured" | "idle";

export interface CrankStep {
  action: CrankAction;
  detail: string;
  signature?: string;
}

export interface CrankResult {
  pact: Address;
  steps: CrankStep[];
  /** Requests that ran out of voting time and were never executed (display only). */
  expiredWaivers: number;
}

const OPEN = 0;
const ACTIVE = 1;
const MATURED = 2;
const FUNDED = 1;

/**
 * Advances one pact as far as the clock allows, in one pass.
 *
 * - Open + join window closed + enough funded members -> `start_pact`
 * - Active + term over -> `accrue_yield` (capture the last slice) then `finalize_pact`
 * - Active + stale yield -> `accrue_yield`
 * - Matured -> `claim_matured` for every funded member (the crank pays the fees)
 *
 * Waiver expiry needs no instruction: `vote_waiver` rejects late votes, so an
 * expired request is simply reported and left alone.
 */
export async function crankPact(
  ctx: CrankContext,
  pact: Address,
  options: { now?: number; accrualGapSecs?: number } = {},
): Promise<CrankResult> {
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const snapshot = await loadPact(ctx.rpc, pact, null);
  if (!snapshot) throw new Error(`Pact ${pact} not found`);

  const expiredWaivers = snapshot.waivers.filter((waiver) => !waiver.executed && waiver.expired).length;
  const result: CrankResult = { pact, steps: [], expiredWaivers };
  const { pact: state, mint } = { pact: snapshot.pact, mint: snapshot.pact.mint };

  if (state.status === OPEN) {
    if (now >= state.startTs && state.fundedCount >= state.minMembers) {
      const instruction = getStartPactInstruction({ pact });
      result.steps.push({
        action: "start_pact",
        signature: await sendInstructions(ctx, [instruction]),
        detail: `${state.fundedCount} funded, join window closed`,
      });
    } else {
      result.steps.push({
        action: "idle",
        detail:
          now < state.startTs
            ? `join window open for ${state.startTs - now}s (${state.fundedCount}/${state.minMembers} funded)`
            : `waiting for ${state.minMembers - state.fundedCount} more funded member(s)`,
      });
    }
    return result;
  }

  if (state.status === ACTIVE) {
    if (now >= state.termEnd) {
      // `finalize_pact` does not accrue, so capture the final slice first.
      const accrue = await getAccrueYieldInstructionAsync({ pact, mint });
      result.steps.push({
        action: "accrue_yield",
        signature: await sendInstructions(ctx, [accrue]),
        detail: "final accrual at term end",
      });
      const finalize = await getFinalizePactInstructionAsync({ pact, mint });
      result.steps.push({
        action: "finalize_pact",
        signature: await sendInstructions(ctx, [finalize]),
        detail: "term over: completion snapshot taken",
      });
    } else if (now - state.lastAccrualTs >= (options.accrualGapSecs ?? 30)) {
      const accrue = await getAccrueYieldInstructionAsync({ pact, mint });
      result.steps.push({
        action: "accrue_yield",
        signature: await sendInstructions(ctx, [accrue]),
        detail: `yield was ${now - state.lastAccrualTs}s stale`,
      });
      return result;
    } else {
      result.steps.push({ action: "idle", detail: `yield is fresh (${now - state.lastAccrualTs}s old)` });
      return result;
    }
  }

  if (state.status === MATURED) {
    const fresh = await loadPact(ctx.rpc, pact, null);
    const claimable = fresh?.members.filter((member) => member.status === FUNDED) ?? [];
    for (const member of claimable) {
      const destination = await ensureTokenAccount(ctx, member.owner, mint);
      const claim = await getClaimMaturedInstructionAsync({
        pact,
        member: member.address,
        destination,
        mint,
      });
      result.steps.push({
        action: "claim_matured",
        signature: await sendInstructions(ctx, [claim]),
        detail: `paid principal + interest + bonus to ${member.owner}`,
      });
    }
    if (claimable.length === 0) result.steps.push({ action: "idle", detail: "every member is settled" });
  }

  return result;
}
