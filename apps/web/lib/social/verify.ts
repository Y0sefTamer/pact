// Server-side membership checks for the social API.
//
// No wallet signature is verified here on purpose: identity is the wallet
// address the client sends, and every write is authorised against on-chain
// membership. That is enough for a devnet demo; anything valuable must still be
// authorised by an on-chain signature (AGENTS 4.6, Q4 of the spike).
import type { Address } from "@solana/kit";
import { createRpc, loadPact, type PactSnapshot } from "@/lib/pact/read";
import { serverRpcUrl } from "@/lib/server/rpc";

export const ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const rpc = createRpc(serverRpcUrl());

export async function loadSnapshot(pact: string): Promise<PactSnapshot | null> {
  if (!ADDRESS_RE.test(pact)) return null;
  return loadPact(rpc, pact as Address, null);
}

/** True when `owner` holds a Member account in this pact (any status but Joined-only counts too). */
export async function isMember(pact: string, owner: string): Promise<boolean> {
  const snapshot = await loadSnapshot(pact);
  if (!snapshot) return false;
  return snapshot.members.some((member) => member.owner === owner);
}

export async function isFundedMember(pact: string, owner: string): Promise<boolean> {
  const snapshot = await loadSnapshot(pact);
  if (!snapshot) return false;
  return snapshot.members.some((member) => member.owner === owner && member.status !== 0);
}

export function badRequest(error: string, status = 400) {
  return Response.json({ ok: false, error }, { status });
}
