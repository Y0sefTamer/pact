// Shared helpers for the devnet scripts.
//
// These scripts talk to devnet only. Signing uses the local Solana CLI keypair
// (or $SOLANA_KEYPAIR); no key material is printed, copied or committed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  fetchEncodedAccount,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";

export const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, "../..");
export const statePath = path.join(here, "devnet.json");

export const RPC_URL = process.env.PACT_RPC_URL ?? process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";
export const CLUSTER = "devnet";
export const EXPLORER = (address: string) => `https://explorer.solana.com/address/${address}?cluster=devnet`;
export const EXPLORER_TX = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

export const USDC_DECIMALS = 6;
export const usdc = (base: number | bigint) => Number(base) / 1_000_000;
export const toBase = (amount: number) => BigInt(Math.round(amount * 1_000_000));

export function rpcClient() {
  return createSolanaRpc(RPC_URL);
}

export function keypairPath() {
  return process.env.SOLANA_KEYPAIR ?? path.join(os.homedir(), ".config/solana/id.json");
}

/** Loads the CLI keypair as a Kit signer. Never logs the secret. */
export function loadAuthoritySigner() {
  const file = keypairPath();
  if (!existsSync(file)) {
    throw new Error(`No keypair at ${file}. Set SOLANA_KEYPAIR or \`solana-keygen new\`.`);
  }
  return createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(file, "utf8"))));
}

export function readState() {
  if (!existsSync(statePath)) return null;
  return JSON.parse(readFileSync(statePath, "utf8"));
}

export function writeState(state: unknown) {
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

/**
 * Sends one transaction: simulate first (so a bad instruction prints program
 * logs instead of a bare RPC error), then send and poll until confirmed.
 */
export async function sendTransaction(rpc: any, feePayer: any, instructions: any[], label: string) {
  const { value: blockhash } = await retry(() => rpc.getLatestBlockhash({ commitment: "confirmed" }).send());
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m: any) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m: any) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m: any) => appendTransactionMessageInstructions(instructions, m),
    (m: any) => setTransactionMessageComputeUnitLimit(400_000, m),
  );
  const signed = await signTransactionMessageWithSigners(message);
  const wire = getBase64EncodedWireTransaction(signed);

  const simulation = await retry(() =>
    rpc
      .simulateTransaction(wire, { encoding: "base64", commitment: "confirmed", sigVerify: false, replaceRecentBlockhash: true })
      .send(),
  );
  if (simulation.value.err) {
    const logs = (simulation.value.logs ?? []).join("\n");
    throw new Error(`${label}: simulation failed ${JSON.stringify(simulation.value.err)}\n${logs}`);
  }

  const signature = await retry(() =>
    rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed" }).send(),
  );
  await waitForConfirmation(rpc, signature);
  console.log(`  sent ${label}: ${signature}`);
  return signature;
}

async function waitForConfirmation(rpc: any, signature: string, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const { value } = await retry(() => rpc.getSignatureStatuses([signature]).send());
    const status = value?.[0];
    if (status?.err) {
      throw new Error(`transaction ${signature} failed: ${JSON.stringify(status.err)}`);
    }
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await sleep(1_500);
  }
  throw new Error(`timed out waiting for ${signature} — check ${EXPLORER_TX(signature)}`);
}

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Public devnet RPC rate-limits bursts; wait instead of failing the run. */
export async function retry<T>(call: () => Promise<T>, attempts = 6): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      lastError = error;
      const context = (error as { context?: { statusCode?: number; message?: string } })?.context;
      const limited = context?.statusCode === 429 || /too many requests|429/i.test(`${context?.message ?? ""} ${String(error)}`);
      if (!limited) throw error;
      await sleep(1_500 * (attempt + 1));
    }
  }
  throw lastError;
}

/** Reads and decodes an Anchor account with the generated codec. */
export async function fetchDecoded(rpc: any, address: string, decode: (account: any) => any) {
  const account = await fetchEncodedAccount(rpc, address);
  if (!account.exists) return null;
  return decode(account);
}

export function explorerLines(entries: Record<string, string>) {
  const width = Math.max(...Object.keys(entries).map((k) => k.length));
  return Object.entries(entries)
    .map(([label, address]) => `  ${label.padEnd(width)}  ${address}  ${EXPLORER(address)}`)
    .join("\n");
}

export function formatUsdc(amount: number | bigint) {
  return `${usdc(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })} USDC`;
}
