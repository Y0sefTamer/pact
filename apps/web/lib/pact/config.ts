// Static devnet configuration for the Pact app.
//
// Everything here is public: the program ID, the cluster and the RPC URL are in
// README.md. The mock mint is *not* here - it is read from the on-chain Config
// account, so the app can never disagree with the deployed program.
import type { Address } from "@solana/kit";

export const CLUSTER = process.env.NEXT_PUBLIC_SOLANA_CLUSTER ?? "devnet";
export const SOLANA_CHAIN = "solana:devnet";

export const RPC_URL =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? process.env.SOLANA_RPC_URL ?? "https://api.devnet.solana.com";

export const PACT_PROGRAM_ADDRESS = (process.env.NEXT_PUBLIC_PACT_PROGRAM_ID ??
  "jwTYtAaQweRVL3NQ7g8tNx28LEPTg2R7agXyPH2BBbw") as Address;

export const USDC_DECIMALS = 6;
export const SCALE = 10n ** 12n;
export const BPS = 10_000n;
export const STAYER_SHARE_BPS = 7_000n;

export const explorerAddress = (address: string) =>
  `https://explorer.solana.com/address/${address}?cluster=${CLUSTER}`;

export const explorerTx = (signature: string) => `https://explorer.solana.com/tx/${signature}?cluster=${CLUSTER}`;
