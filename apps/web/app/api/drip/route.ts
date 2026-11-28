import { NextResponse } from "next/server";
import {
  AccountRole,
  appendTransactionMessageInstruction,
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
import { ApiError, guarded, jsonError, safeDetail } from "@/lib/server/api";
import { keySigner } from "@/lib/server/keys";
import { assertDevnet, devnetConfigured, serverRpcUrl } from "@/lib/server/rpc";
import {
  claimDripAddress,
  countDripsForIpSince,
  countDripsSince,
  recordDrip,
  releaseDripAddress,
} from "@/lib/social/store";

/**
 * Devnet SOL drip: the fee payer for a member-signed instruction is the member's
 * own wallet (AGENTS 4.6 rung 3 - no relayer, no partial signing), so a fresh
 * Phantom with zero SOL cannot join a pact. This sends a small, capped amount of
 * devnet SOL so the member can pay their own transaction fee.
 *
 * The paying key comes from `DRIP_KEYPAIR` (base58 or JSON byte array), else
 * `DRIP_KEYPAIR_PATH`, else the main `SOLANA_KEYPAIR`. It never leaves this
 * process: no route returns it, no log line prints it, and the response carries
 * only the address we sent to.
 *
 * Devnet safety is a three-way check: the `CLUSTER=devnet` flag, the RPC URL
 * hint, and the RPC's own genesis hash - so a custom devnet provider whose URL
 * never says "devnet" still works.
 */

const DRIP_LAMPORTS = 50_000_000n; // 0.05 SOL
const LOW_BALANCE_LAMPORTS = 20_000_000n; // 0.02 SOL - below this, a wallet needs the drip
const MIN_SERVER_LAMPORTS = 1_000_000_000n; // refuse to hand out our last SOL
const PER_IP_PER_HOUR = 5;
const DAILY_CAP = 100;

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

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request) {
  return guarded("drip", async () => {
    if (!devnetConfigured()) {
      return jsonError(403, "The devnet SOL drip only runs on devnet.", "set CLUSTER=devnet or a devnet RPC URL");
    }

    const body = (await request.json().catch(() => null)) as { address?: string } | null;
    const raw = body?.address?.trim() ?? "";
    if (!raw) return jsonError(400, "Send the wallet address you want devnet SOL for.");
    if (!isAddress(raw)) return jsonError(400, "That doesn't look like a Solana wallet address.");

    const recipient = raw as Address;
    const ip = clientIp(request);
    const nowSec = Math.floor(Date.now() / 1000);

    const rpc = createSolanaRpc(serverRpcUrl());
    await assertDevnet(rpc);

    // Atomic reservation first: two racing lambdas cannot both drip one address.
    if (!(await claimDripAddress(recipient))) {
      return jsonError(429, "This wallet already got devnet SOL from us. Open faucet.solana.com for more.");
    }

    try {
      if ((await countDripsForIpSince(ip, nowSec - 3_600)) >= PER_IP_PER_HOUR) {
        await releaseDripAddress(recipient);
        return jsonError(429, "Too many requests from this network. Try again in an hour.");
      }
      if ((await countDripsSince(nowSec - 86_400)) >= DAILY_CAP) {
        await releaseDripAddress(recipient);
        return jsonError(429, "We've sent all the devnet SOL we can today. Try again tomorrow.");
      }

      const payer = await keySigner("drip");

      // Already funded? Nothing to send, and nothing to record.
      const { value: balance } = await rpc.getBalance(recipient).send();
      if (balance >= LOW_BALANCE_LAMPORTS) {
        await releaseDripAddress(recipient);
        return NextResponse.json({
          ok: true,
          skipped: true,
          message: "That wallet already has devnet SOL.",
          balanceLamports: balance.toString(),
        });
      }

      const { value: serverBalance } = await rpc.getBalance(payer.address).send();
      if (serverBalance < MIN_SERVER_LAMPORTS) {
        await releaseDripAddress(recipient);
        return jsonError(503, "Our devnet SOL is running low. Use faucet.solana.com instead.");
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

      // Best-effort confirmation inside the function budget; the transfer is
      // already sent, so a slow cluster must not read as a failure.
      await waitForConfirmation(rpc, signature);
      await recordDrip(recipient, ip);

      return NextResponse.json({
        ok: true,
        signature,
        amountLamports: DRIP_LAMPORTS.toString(),
        address: recipient,
      });
    } catch (error) {
      // The send never landed: give the address back so a retry still works.
      await releaseDripAddress(recipient).catch(() => undefined);
      if (error instanceof ApiError) throw error;
      throw new ApiError(
        502,
        "The drip didn't go through. Try again or use faucet.solana.com.",
        safeDetail(error, 200),
      );
    }
  });
}

async function waitForConfirmation(rpc: ReturnType<typeof createSolanaRpc>, signature: string, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value } = await rpc.getSignatureStatuses([signature as never]).send();
    const status = value?.[0];
    if (status?.err) throw new Error("transaction failed on devnet");
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }
}
