#!/usr/bin/env node
// Batch 0 spike: derive the Pact PDA and its vault token account from the frozen
// seeds in AGENTS.md section 4.2. No RPC needed — pure address derivation.
//
// usage: node scripts/spike/derive.mjs <programId> <creator> <pactId> <mint>

import {
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
  getUtf8Encoder,
} from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";

const [programId, creator, pactIdRaw, mint] = process.argv.slice(2);

if (!programId || !creator || !pactIdRaw || !mint) {
  console.error("usage: node scripts/spike/derive.mjs <programId> <creator> <pactId> <mint>");
  process.exit(1);
}

const addressEncoder = getAddressEncoder();
const pactId = BigInt(pactIdRaw);

const [pactPda] = await getProgramDerivedAddress({
  programAddress: programId,
  seeds: [
    getUtf8Encoder().encode("pact"),
    addressEncoder.encode(creator),
    getU64Encoder().encode(pactId),
  ],
});

const [vault] = await findAssociatedTokenPda({
  owner: pactPda,
  mint,
  tokenProgram: TOKEN_PROGRAM_ADDRESS,
});

console.log(
  JSON.stringify(
    {
      programId,
      creator,
      pactId: pactId.toString(),
      pactPda,
      vault,
      mint,
      tokenProgram: TOKEN_PROGRAM_ADDRESS,
    },
    null,
    2,
  ),
);
