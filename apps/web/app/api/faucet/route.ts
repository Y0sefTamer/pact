import { NextResponse } from "next/server";
import {
  appendTransactionMessageInstructions,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
} from "@solana/kit";
import {
  fetchMaybeMint,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { USDC_DECIMALS } from "@/lib/pact/config";
import { loadConfig } from "@/lib/pact/read";
import { ApiError, guarded, jsonError, safeDetail } from "@/lib/server/api";
import { keySigner } from "@/lib/server/keys";
import { assertDevnet, devnetConfigured, serverRpcUrl } from "@/lib/server/rpc";

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DEFAULT_AMOUNT = 25_000_000n; // 25 test USDC
const MAX_AMOUNT = 100_000_000n;

/**
 * Devnet-only faucet: mints the mock USDC to a member's wallet so they can fund
 * their pledge. The Pollar ramp has no devnet corridors (docs/pollar-spike.md,
 * Q3), so this is the documented stand-in.
 *
 * The mint authority comes from `SOLANA_KEYPAIR` (base58 or JSON byte array) or
 * `SOLANA_KEYPAIR_PATH` for local dev - see lib/server/keys.ts. It never leaves
 * the server: no response field, no log line.
 */
export async function POST(request: Request) {
  return guarded("faucet", async () => {
    if (!devnetConfigured()) {
      return jsonError(403, "The faucet is devnet-only.", "set CLUSTER=devnet or point the RPC at devnet");
    }

    const body = (await request.json().catch(() => null)) as { address?: string; amount?: string } | null;
    const address = body?.address?.trim() ?? "";
    if (!ADDRESS_RE.test(address)) {
      return jsonError(400, "That wallet address doesn't look right.");
    }

    const amount = clampAmount(body?.amount);
    const authority = await keySigner("signer");

    const rpc = createSolanaRpc(serverRpcUrl());
    await assertDevnet(rpc);

    const config = await loadConfig(rpc);
    if (!config) return jsonError(503, "Pact isn't seeded on devnet yet.");

    const mint = await fetchMaybeMint(rpc, config.mint);
    if (!mint.exists) return jsonError(503, "The mock USDC mint is missing.");

    const mintAuthority = mint.data.mintAuthority;
    if (mintAuthority.__option !== "Some" || mintAuthority.value !== authority.address) {
      return jsonError(503, "This server's key isn't the mint authority for the pact mint.");
    }

    const owner = address as Address;
    const [ata] = await findAssociatedTokenPda({
      owner,
      mint: config.mint,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    });

    const instructions = [
      await getCreateAssociatedTokenIdempotentInstructionAsync({
        payer: authority,
        owner,
        mint: config.mint,
      }),
      getMintToCheckedInstruction({
        mint: config.mint,
        token: ata,
        mintAuthority: authority,
        amount,
        decimals: USDC_DECIMALS,
      }),
    ];

    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayerSigner(authority, tx),
      (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
      (tx) => appendTransactionMessageInstructions(instructions, tx),
    );
    const signed = await signTransactionMessageWithSigners(message);
    let signature: string;
    try {
      signature = await rpc
        .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
        .send();
    } catch (error) {
      throw new ApiError(502, "Couldn't send test USDC.", safeDetail(error, 200));
    }

    return NextResponse.json({ ok: true, ata, signature, amount: amount.toString() });
  });
}

function clampAmount(raw: string | undefined): bigint {
  try {
    const value = raw ? BigInt(raw) : DEFAULT_AMOUNT;
    if (value <= 0n) return DEFAULT_AMOUNT;
    return value > MAX_AMOUNT ? MAX_AMOUNT : value;
  } catch {
    return DEFAULT_AMOUNT;
  }
}
