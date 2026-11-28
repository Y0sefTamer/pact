import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import type { Address } from "@solana/kit";
import {
  fetchMaybeMint,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { USDC_DECIMALS, RPC_URL } from "@/lib/pact/config";
import { loadConfig } from "@/lib/pact/read";

const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DEFAULT_AMOUNT = 25_000_000n; // 25 test USDC
const MAX_AMOUNT = 100_000_000n;

/**
 * Devnet-only faucet: mints the mock USDC to a member's wallet so they can fund
 * their pledge. The Pollar ramp has no devnet corridors (docs/pollar-spike.md,
 * Q3), so this is the documented stand-in. The mint authority keypair is read
 * from SOLANA_KEYPAIR_PATH on the server and never leaves it.
 */
export async function POST(request: Request) {
  if (!RPC_URL.includes("devnet")) {
    return NextResponse.json({ ok: false, error: "Faucet is devnet-only." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { address?: string; amount?: string } | null;
  const address = body?.address?.trim() ?? "";
  if (!ADDRESS_RE.test(address)) {
    return NextResponse.json({ ok: false, error: "That wallet address doesn't look right." }, { status: 400 });
  }

  const amount = clampAmount(body?.amount);

  const keypairPath = process.env.SOLANA_KEYPAIR_PATH;
  if (!keypairPath) {
    return NextResponse.json(
      { ok: false, error: "Faucet isn't configured on this server.", detail: "SOLANA_KEYPAIR_PATH missing" },
      { status: 500 },
    );
  }

  try {
    const rpc = createSolanaRpc(RPC_URL);
    const config = await loadConfig(rpc);
    if (!config) return NextResponse.json({ ok: false, error: "Pact isn't seeded on devnet yet." }, { status: 503 });

    const mint = await fetchMaybeMint(rpc, config.mint);
    if (!mint.exists) return NextResponse.json({ ok: false, error: "The mock USDC mint is missing." }, { status: 503 });

    const authority = await createKeyPairSignerFromBytes(
      Uint8Array.from(JSON.parse(readFileSync(keypairPath, "utf8")) as number[]),
    );
    const mintAuthority = mint.data.mintAuthority;
    if (mintAuthority.__option !== "Some" || mintAuthority.value !== authority.address) {
      return NextResponse.json(
        { ok: false, error: "This server's key isn't the mint authority for the pact mint." },
        { status: 503 },
      );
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
    const signature = await rpc
      .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
      .send();

    return NextResponse.json({ ok: true, ata, signature, amount: amount.toString() });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: "Couldn't send test USDC.", detail: (error as Error).message?.slice(-300) },
      { status: 502 },
    );
  }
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
