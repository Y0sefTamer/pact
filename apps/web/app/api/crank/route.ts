import { NextResponse } from "next/server";
import type { Address } from "@solana/kit";
import { crankPact } from "@/lib/pact/crank";
import { createRpc } from "@/lib/pact/read";
import { guarded, jsonError } from "@/lib/server/api";
import { keySigner } from "@/lib/server/keys";
import { assertDevnet, devnetConfigured, serverRpcUrl } from "@/lib/server/rpc";

/**
 * Permissionless keeper endpoint: one *bounded* pass over a pact, doing whatever
 * the clock allows. Every instruction it sends is permissionless on-chain, so
 * the relayer signs nothing on behalf of members - it only pays fees.
 *
 * Serverless-safe by construction: a pass stops after a few instructions or a
 * few seconds and returns, so the next invocation continues where this one
 * stopped. Nothing here sleeps for long. The paying key comes from
 * `SOLANA_KEYPAIR` / `SOLANA_KEYPAIR_PATH` and never leaves the server.
 *
 * Triggering it: a Vercel Cron job, or `pnpm devnet:crank` locally. There is no
 * schedule in this repo - add one when you want it.
 */
export const maxDuration = 60;

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
/** Leave room for a cold start and the response inside the function budget. */
const PASS_BUDGET_MS = 25_000;
const PASS_MAX_STEPS = 4;

export async function POST(request: Request) {
  return guarded("crank", async () => {
    if (!devnetConfigured()) {
      return jsonError(403, "The crank is devnet-only.", "set CLUSTER=devnet or a devnet RPC URL");
    }

    const body = (await request.json().catch(() => null)) as
      | { pact?: string; accrualGapSecs?: number; maxSteps?: number }
      | null;
    const pact = body?.pact?.trim() ?? "";
    if (!ADDRESS_RE.test(pact)) {
      return jsonError(400, "That pact address doesn't look right.");
    }

    const rpc = createRpc(serverRpcUrl());
    await assertDevnet(rpc);

    const signer = await keySigner("signer");
    const result = await crankPact({ rpc, signer }, pact as Address, {
      accrualGapSecs: clampGap(body?.accrualGapSecs),
      maxSteps: clampSteps(body?.maxSteps),
      budgetMs: PASS_BUDGET_MS,
    });

    return NextResponse.json({ ok: true, ...result });
  });
}

function clampGap(raw: number | undefined): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 30;
  return Math.min(Math.max(Math.floor(raw), 5), 3_600);
}

function clampSteps(raw: number | undefined): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return PASS_MAX_STEPS;
  return Math.min(Math.max(Math.floor(raw), 1), PASS_MAX_STEPS);
}
