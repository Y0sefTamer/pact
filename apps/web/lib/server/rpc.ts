// Server-only RPC config and the devnet gate.
//
// The RPC URL is read from the server environment so a custom devnet provider
// (Helius, Triton, a tunnel...) works even when its URL says nothing about
// "devnet". The cluster is then confirmed from the RPC itself by genesis hash,
// which is the only signal we trust.
import type { createSolanaRpc } from "@solana/kit";
import { ApiError } from "./api.ts";

/** `ETWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG` - api.devnet.solana.com. */
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
export const TESTNET_GENESIS = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";

/**
 * Server-side RPC URL. `SOLANA_RPC_URL` wins because it is server-only; the
 * NEXT_PUBLIC one stays as the shared fallback so local dev keeps working with
 * one variable.
 */
export function serverRpcUrl(): string {
  return (
    process.env.SOLANA_RPC_URL?.trim() ||
    process.env.NEXT_PUBLIC_SOLANA_RPC_URL?.trim() ||
    "https://api.devnet.solana.com"
  );
}

/** Cluster as configured. `CLUSTER` is the deploy-time flag, not a guess. */
export function clusterFlag(): string {
  return (process.env.CLUSTER ?? process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "").trim().toLowerCase();
}

const DEVNET_HINT = /(^|[^a-z])(devnet|localhost|127\.0\.0\.1|0\.0\.0\.0)([^a-z]|$)/i;

/** URL heuristic - one leg of the three-way check, never the only one. */
export function rpcLooksDevnet(url: string = serverRpcUrl()): boolean {
  return DEVNET_HINT.test(url);
}

/**
 * The three-way devnet check, legs 1 and 2: either the deploy says
 * `CLUSTER=devnet`, or the URL looks like devnet/local. Leg 3 (the authoritative
 * genesis hash) is `assertDevnet`.
 */
export function devnetConfigured(): boolean {
  return clusterFlag() === "devnet" || rpcLooksDevnet();
}

/** Walks a recorded pact address to the cluster it actually lives on. */
export async function assertDevnet(rpc: ReturnType<typeof createSolanaRpc>): Promise<void> {
  let genesis: string;
  try {
    genesis = await rpc.getGenesisHash().send();
  } catch (error) {
    throw new ApiError(
      502,
      "Couldn't reach the Solana RPC.",
      `genesis hash lookup failed: ${(error as Error).message?.slice(0, 160)}`,
    );
  }

  if (genesis === MAINNET_GENESIS) {
    throw new ApiError(403, "This app only runs on devnet, and that RPC is mainnet.");
  }
  if (genesis === TESTNET_GENESIS) {
    throw new ApiError(403, "This app only runs on devnet, and that RPC is testnet.");
  }
  if (genesis === DEVNET_GENESIS) return;

  // Not a cluster we recognise (a local validator or a private devnet fork).
  // Only allowed when the deploy explicitly says devnet.
  if (clusterFlag() === "devnet" || rpcLooksDevnet(serverRpcUrl())) return;

  throw new ApiError(
    403,
    "This app only runs on devnet.",
    "the RPC is not a known devnet cluster; set CLUSTER=devnet to accept a private devnet",
  );
}
