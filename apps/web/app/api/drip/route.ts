import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";
import {
  AccountRole,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  isAddress,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
} from "@solana/kit";
import { CLUSTER, RPC_URL } from "@/lib/pact/config";
import { countDripsForIpSince, countDripsSince, hasDripped, recordDrip } from "@/lib/social/store";

/**
 * Devnet SOL drip: the fee payer for a member-signed instruction is the member's
 * own wallet (AGENTS 4.6 rung 3 - no relayer, no partial signing), so a fresh
 * Phantom with zero SOL cannot join a pact. This sends a small, capped amount of
 * devnet SOL so the member can pay their own transaction fee.
 *
 * Server-only. The keypair is read from DRIP_KEYPAIR_PATH, else
 * SOLANA_KEYPAIR_PATH, and never leaves this process: no route returns it, no
 * log line prints it, and the response carries only the address we sent to.
 */

const DRIP_LAMPORTS = 50_000_000n; // 0.05 SOL
const LOW_BALANCE_LAMPORTS = 20_000_000n; // 0.02 SOL - below this, a wallet needs the drip
const MIN_SERVER_LAMPORTS = 1_000_000_000n; // refuse to hand out our last SOL
const PER_IP_PER_HOUR = 5;
const DAILY_CAP = 100;

/** Genesis hash is the only trustworthy "which cluster is this" signal. */
const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

/** System program transfer: 4-byte little-endian instruction index, then u64. */
const SYSTEM_PROGRAM = "11111111111111111111111111111111" as Address;

function transferSol(from: Address, to: Address, amount: bigint): Instruction {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true); // Transfer
  view.setBigUint64(4, amount, true);
  return {
    programAddress: SYSTEM_PROGRAM,
    accounts: [
      { address: from, role: AccountRole.WRITABLE_SIGNER },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

const fail = (status: number, error: string, detail?: string) =>
  NextResponse.json({ ok: false, error, ...(detail ? { detail } : {}) }, { status });

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  try {
    return await handler(request);
  } catch (error) {
    return fail(502, "The drip hit an unexpected error.", (error as Error)?.message?.slice(0, 200));
  }
}

async function handler(request: Request) {
  // Devnet only, checked twice: the env flag and the RPC's genesis hash.
  if (CLUSTER !== "devnet" || !RPC_URL.includes("devnet")) {
    return fail(403, "The devnet SOL drip only runs on devnet.");
  }

  const body = (await request.json().catch(() => null)) as { address?: string } | null;
  const raw = body?.address?.trim() ?? "";
  if (!raw) return fail(400, "Send the wallet address you want devnet SOL for.");
  if (!isAddress(raw)) return fail(400, "That doesn't look like a Solana wallet address.");

  const recipient = raw as Address;
  const ip = clientIp(request);
  const now = Math.floor(Date.now() / 1000);

  if (hasDripped(recipient)) {
    return fail(429, "This wallet already got devnet SOL from us. Open faucet.solana.com for more.");
  }
  if (countDripsForIpSince(ip, now - 3_600) >= PER_IP_PER_HOUR) {
    return fail(429, "Too many requests from this network. Try again in an hour.");
  }
  if (countDripsSince(now - 86_400) >= DAILY_CAP) {
    return fail(429, "We've sent all the devnet SOL we can today. Try again tomorrow.");
  }

  const keypairPath = process.env.DRIP_KEYPAIR_PATH ?? process.env.SOLANA_KEYPAIR_PATH;
  if (!keypairPath) return fail(503, "The drip isn't configured on this server.");

  const rpc = createSolanaRpc(RPC_URL);

  try {
    const genesis = await rpc.getGenesisHash().send();
    if (genesis !== DEVNET_GENESIS) {
      return fail(403, "This RPC isn't devnet, so the drip is off.");
    }

    const payer = await createKeyPairSignerFromBytes(
      Uint8Array.from(JSON.parse(readFileSync(/*turbopackIgnore: true*/ keypairPath, "utf8")) as number[]),
    );

    // Already funded? Nothing to send, and nothing to record.
    const { value: balance } = await rpc.getBalance(recipient).send();
    if (balance >= LOW_BALANCE_LAMPORTS) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        message: "That wallet already has devnet SOL.",
        balanceLamports: balance.toString(),
      });
    }

    const { value: serverBalance } = await rpc.getBalance(payer.address).send();
    if (serverBalance < MIN_SERVER_LAMPORTS) {
      return fail(503, "Our devnet SOL is running low. Use faucet.solana.com instead.");
    }

    const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (tx) => setTransactionMessageFeePayerSigner(payer, tx),
      (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
      (tx) => appendTransactionMessageInstruction(transferSol(payer.address, recipient, DRIP_LAMPORTS), tx),
    );
    const signed = await signTransactionMessageWithSigners(message);
    const signature = await rpc
      .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" })
      .send();

    await waitForConfirmation(rpc, signature);
    recordDrip(recipient, ip);

    return NextResponse.json({
      ok: true,
      signature,
      amountLamports: DRIP_LAMPORTS.toString(),
      address: recipient,
    });
  } catch (error) {
    // Message only - never the key, never the keypair file contents.
    return fail(502, "The drip didn't go through. Try again or use faucet.solana.com.", (error as Error).message?.slice(-200));
  }
}

async function waitForConfirmation(rpc: ReturnType<typeof createSolanaRpc>, signature: string, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value } = await rpc.getSignatureStatuses([signature as never]).send();
    const status = value?.[0];
    if (status?.err) throw new Error("transaction failed on devnet");
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
}
