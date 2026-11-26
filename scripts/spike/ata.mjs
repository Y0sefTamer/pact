#!/usr/bin/env node
// Batch 0 spike: associated token account for (owner, mint) on the classic SPL
// Token program. Pure derivation, no RPC.
//
// usage: node scripts/spike/ata.mjs <owner> <mint>

import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";

const [owner, mint] = process.argv.slice(2);
if (!owner || !mint) {
  console.error("usage: node scripts/spike/ata.mjs <owner> <mint>");
  process.exit(1);
}

const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
console.log(ata);
