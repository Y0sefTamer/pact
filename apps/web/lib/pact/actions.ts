// Write-side data layer: every program call the UI can make, in one place.
//
// Framework-free (Kit only), so the devnet verification script can drive the
// exact same functions the buttons call. The `signer` is a Kit
// `TransactionSigner` - a Wallet Standard wallet account in the browser
// (AGENTS 4.6, rung 3) or a local keypair in tests.
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  findInboxPda,
  findMemberPda,
  findReservePda,
  findPactPda,
  getClaimMaturedInstructionAsync,
  getCreatePactInstructionAsync,
  getEarlyExitInstructionAsync,
  getJoinPactInstructionAsync,
  getReconcileDepositInstructionAsync,
  getRequestWaiverInstructionAsync,
  getVoteWaiverInstructionAsync,
} from "@pact/client";
import {
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import type { Address } from "@solana/kit";
import { USDC_DECIMALS } from "./config.ts";
import { createPactArgs, type TemplatePreset } from "./templates.ts";
import { loadConfig, type Rpc } from "./read.ts";

export interface WalletContext {
  rpc: Rpc;
  signer: TransactionSigner;
  /** Optional separate fee payer (a relayer). Falls back to the wallet. */
  feePayer?: TransactionSigner;
}

export interface SentTransaction {
  signature: string;
  pactAddress?: Address;
}

/** create_pact: the connected wallet is the creator and pays the rent. */
export async function createPact(
  ctx: WalletContext,
  template: TemplatePreset,
  mint: Address,
): Promise<SentTransaction> {
  const args = createPactArgs(template);
  const instruction = await getCreatePactInstructionAsync({
    creator: ctx.signer,
    feePayer: ctx.feePayer ?? ctx.signer,
    mint,
    ...args,
  });
  const [pactAddress] = await findPactPda({ creator: ctx.signer.address, pactId: args.pactId });
  const signature = await sendInstructions(ctx, [instruction]);
  return { signature, pactAddress };
}

/** join_pact: creates the Member and their inbox token account. */
export async function joinPact(ctx: WalletContext, pact: Address, mint: Address): Promise<SentTransaction> {
  const instruction = await getJoinPactInstructionAsync({
    memberOwner: ctx.signer,
    feePayer: ctx.feePayer ?? ctx.signer,
    pact,
    mint,
  });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/**
 * The funded-member path: move USDC from the member's wallet into their inbox
 * and reconcile it in the same transaction (the program credits the inbox
 * balance that the transfer just filled). One wallet signature, one confirmation.
 */
export async function depositToInbox(
  ctx: WalletContext,
  pact: Address,
  owner: Address,
  mint: Address,
  amount: bigint,
): Promise<SentTransaction> {
  const member = await memberAddress(pact, owner);
  const [inbox] = await findInboxPda({ member });
  const [source] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const transfer = getTransferCheckedInstruction({
    source,
    mint,
    destination: inbox,
    authority: ctx.signer,
    amount,
    decimals: USDC_DECIMALS,
  });
  const reconcile = await getReconcileDepositInstructionAsync({ pact, member, mint });
  return { signature: await sendInstructions(ctx, [transfer, reconcile]) };
}

/** reconcile_deposit: permissionless - moves the inbox balance into the vault. */
export async function reconcileDeposit(
  ctx: WalletContext,
  pact: Address,
  owner: Address,
  mint: Address,
): Promise<SentTransaction> {
  const member = await memberAddress(pact, owner);
  const instruction = await getReconcileDepositInstructionAsync({ pact, member, mint });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/** early_exit: refund before the start, forfeit-the-yield exit during the term. */
export async function earlyExit(
  ctx: WalletContext,
  pact: Address,
  mint: Address,
): Promise<SentTransaction> {
  const destination = await ensureTokenAccount(ctx, ctx.signer.address, mint);
  const member = await memberAddress(pact, ctx.signer.address);
  const instruction = await getEarlyExitInstructionAsync({
    memberOwner: ctx.signer,
    feePayer: ctx.feePayer ?? ctx.signer,
    pact,
    member,
    destination,
    mint,
  });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/** request_waiver: `reason` is a tag; the free text stays in the browser. */
export async function requestWaiver(
  ctx: WalletContext,
  pact: Address,
  reason: number,
): Promise<SentTransaction> {
  const member = await memberAddress(pact, ctx.signer.address);
  const instruction = await getRequestWaiverInstructionAsync({
    memberOwner: ctx.signer,
    feePayer: ctx.feePayer ?? ctx.signer,
    pact,
    member,
    reason,
  });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/**
 * vote_waiver: support-only and stake-weighted. When the quorum is reached the
 * program pays the requester in the same transaction, so the requester must
 * have a token account to receive it - we make sure of that first.
 */
export async function voteWaiver(
  ctx: WalletContext,
  pact: Address,
  requesterOwner: Address,
  mint: Address,
): Promise<SentTransaction> {
  const destination = await ensureTokenAccount(ctx, requesterOwner, mint);
  const requesterMember = await memberAddress(pact, requesterOwner);
  const instruction = await getVoteWaiverInstructionAsync({
    voter: ctx.signer,
    feePayer: ctx.feePayer ?? ctx.signer,
    pact,
    requesterMember,
    destination,
    mint,
  });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/**
 * Backer top-up: a plain transfer into the pact's reserve, which funds the group
 * completion bonus. No instruction - just a token transfer to a PDA account.
 */
export async function topUpReserve(
  ctx: WalletContext,
  pact: Address,
  mint: Address,
  amount: bigint,
): Promise<SentTransaction> {
  const [reserve] = await findReservePda({ pact });
  const [source] = await findAssociatedTokenPda({
    owner: ctx.signer.address,
    mint,
    tokenProgram: TOKEN_PROGRAM_ADDRESS,
  });
  const transfer = getTransferCheckedInstruction({
    source,
    mint,
    destination: reserve,
    authority: ctx.signer,
    amount,
    decimals: USDC_DECIMALS,
  });
  return { signature: await sendInstructions(ctx, [transfer]) };
}

/** claim_matured: permissionless; anyone can settle a mature member. */
export async function claimMatured(
  ctx: WalletContext,
  pact: Address,
  owner: Address,
  mint: Address,
): Promise<SentTransaction> {
  const destination = await ensureTokenAccount(ctx, owner, mint);
  const member = await memberAddress(pact, owner);
  const instruction = await getClaimMaturedInstructionAsync({ pact, member, destination, mint });
  return { signature: await sendInstructions(ctx, [instruction]) };
}

/** Reads the mint from Config; callers never hardcode it. */
export async function programMint(ctx: WalletContext): Promise<Address> {
  const config = await loadConfig(ctx.rpc);
  if (!config) throw new Error("Pact isn't set up on this cluster yet (no Config account).");
  return config.mint;
}

async function memberAddress(pact: Address, owner: Address): Promise<Address> {
  const [member] = await findMemberPda({ pact, memberOwner: owner });
  return member;
}

/** Creates the wallet's USDC account if it is missing; returns it either way. */
export async function ensureTokenAccount(
  ctx: WalletContext,
  owner: Address,
  mint: Address,
  options: SendOptions = {},
): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const { fetchMaybeToken } = await import("@solana-program/token");
  const existing = await fetchMaybeToken(ctx.rpc, ata);
  if (existing.exists) return ata;
  const instruction = await getCreateAssociatedTokenIdempotentInstructionAsync({
    payer: ctx.feePayer ?? ctx.signer,
    owner,
    mint,
  });
  await sendInstructions(ctx, [instruction], options);
  return ata;
}

export interface SendOptions {
  /**
   * How long to wait for confirmation before giving up. The UI keeps the
   * default (a member is watching); the serverless crank shortens it so one
   * request stays inside its function budget.
   */
  confirmTimeoutMs?: number;
}

/** Builds, signs (wallet or keypair) and confirms one transaction. */
export async function sendInstructions(
  ctx: WalletContext,
  instructions: Instruction[],
  options: SendOptions = {},
): Promise<string> {
  const feePayer = ctx.feePayer ?? ctx.signer;
  const { value: blockhash } = await withRetry(() => ctx.rpc.getLatestBlockhash({ commitment: "confirmed" }).send());
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (tx) => setTransactionMessageFeePayerSigner(feePayer, tx),
    (tx) => setTransactionMessageLifetimeUsingBlockhash(blockhash, tx),
    (tx) => appendTransactionMessageInstructions(instructions, tx),
    (tx) => setTransactionMessageComputeUnitLimit(200_000, tx),
  );
  const signed = await signTransactionMessageWithSigners(message);
  const wire = getBase64EncodedWireTransaction(signed);
  const signature = await withRetry(() =>
    ctx.rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed" }).send(),
  );
  await waitForConfirmation(ctx.rpc, signature, options.confirmTimeoutMs);
  return signature;
}

async function waitForConfirmation(rpc: Rpc, signature: string, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value } = await withRetry(() => rpc.getSignatureStatuses([signature as never]).send());
    const status = value?.[0];
    if (status?.err) throw new Error(`transaction failed: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error(`Transaction ${signature.slice(0, 8)}… is taking too long. Check the explorer.`);
}

/** Public devnet RPC rate-limits bursts; back off instead of failing a payment. */
async function withRetry<T>(call: () => Promise<T>, attempts = 6): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      lastError = error;
      if (!isRateLimited(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_500 * (attempt + 1)));
    }
  }
  throw lastError;
}

function isRateLimited(error: unknown): boolean {
  const context = (error as { context?: { statusCode?: number; message?: string } })?.context;
  return context?.statusCode === 429 || /too many requests|429/i.test(`${context?.message ?? ""} ${String(error)}`);
}
