import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import type { Address } from "@solana/kit";
import { RPC_URL } from "@/lib/pact/config";
import { createRpc } from "@/lib/pact/read";
import { crankPact } from "@/lib/pact/crank";

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Permissionless keeper endpoint: one pass over a pact, doing whatever the clock
 * allows. Every instruction it sends is permissionless on-chain, so the relayer
 * signs nothing on behalf of members - it only pays fees. The keypair is read
 * from SOLANA_KEYPAIR_PATH on the server and never leaves it.
 */
export async function POST(request: Request) {
  if (!RPC_URL.includes("devnet")) {
    return NextResponse.json({ ok: false, error: "The crank is devnet-only." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { pact?: string; accrualGapSecs?: number } | null;
  const pact = body?.pact?.trim() ?? "";
  if (!ADDRESS_RE.test(pact)) {
    return NextResponse.json({ ok: false, error: "That pact address doesn't look right." }, { status: 400 });
  }

  const keypairPath = process.env.SOLANA_KEYPAIR_PATH;
  if (!keypairPath) {
    return NextResponse.json(
      { ok: false, error: "The crank isn't configured on this server.", detail: "SOLANA_KEYPAIR_PATH missing" },
      { status: 500 },
    );
  }

  try {
    const signer = await createKeyPairSignerFromBytes(
      Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")) as number[]),
    );
    const result = await crankPact(
      { rpc: createRpc(RPC_URL), signer },
      pact as Address,
      { accrualGapSecs: clampGap(body?.accrualGapSecs) },
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: "The crank couldn't advance this pact.", detail: (error as Error).message?.slice(-300) },
      { status: 502 },
    );
  }
}

function clampGap(raw: number | undefined): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 30;
  return Math.min(Math.max(Math.floor(raw), 5), 3_600);
}
