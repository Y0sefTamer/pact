// §5.2 devnet verification: the full lifecycle on the real clock.
//
//   pnpm devnet:seed
//   pnpm devnet:lifecycle
//
// create -> join -> fund inbox -> reconcile -> (join window) -> start_pact ->
// accrue_yield -> (90 s term) -> accrue_yield -> finalize_pact -> claim_matured.
//
// The chain clock is the clock: this script sleeps, it never warps. Every
// program call comes from `@pact/client`; the plain SPL transfers that fund the
// inboxes are the same shape the app's sponsored transfer takes (AGENTS 4.5).
//
// Timing knobs (defaults keep the run near two minutes):
//   PACT_LIFECYCLE_JOIN_SECS   join window            (20)
//   PACT_LIFECYCLE_TERM_SECS   term length            (90)
//   PACT_LIFECYCLE_PRINCIPAL   per-member deposit      (10)
//
// The yield rate is boosted so the numbers are visible on a 90-second term:
// 111_111_111 / SCALE per second is ~1% of principal over 90 seconds.
import { generateKeyPairSigner } from "@solana/kit";
import {
  PACT_PROGRAM_ADDRESS,
  fetchMaybeMember,
  fetchMaybePact,
  findInboxPda,
  findMemberPda,
  findPactPda,
  findReservePda,
  findVaultPda,
  getAccrueYieldInstructionAsync,
  getClaimMaturedInstructionAsync,
  getCreatePactInstructionAsync,
  getFinalizePactInstructionAsync,
  getJoinPactInstructionAsync,
  getReconcileDepositInstructionAsync,
  getStartPactInstruction,
} from "@pact/client";
import {
  fetchMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  getTransferCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import {
  CLUSTER,
  RPC_URL,
  USDC_DECIMALS,
  explorerLines,
  formatUsdc,
  loadAuthoritySigner,
  readState,
  rpcClient,
  sendTransaction,
  sleep,
  toBase,
} from "./lib.ts";

const JOIN_SECS = Number(process.env.PACT_LIFECYCLE_JOIN_SECS ?? 20);
const TERM_SECS = Number(process.env.PACT_LIFECYCLE_TERM_SECS ?? 90);
const PRINCIPAL = toBase(Number(process.env.PACT_LIFECYCLE_PRINCIPAL ?? 10));
const SCALE = 10n ** 12n;
const BPS = 10_000n;

const state = readState();
if (!state) {
  console.error("No scripts/devnet/devnet.json. Run `pnpm devnet:seed` first.");
  process.exit(1);
}

const rpc = rpcClient();
const authority = await loadAuthoritySigner();
const mint: string = state.mint.address;

console.log(`Pact devnet lifecycle (${CLUSTER}, real clock)`);
console.log(`  rpc       ${RPC_URL}`);
console.log(`  program   ${PACT_PROGRAM_ADDRESS}`);
console.log(`  mint      ${mint}`);
console.log(`  plan      ${JOIN_SECS}s join window, ${TERM_SECS}s term, ${formatUsdc(PRINCIPAL)} per member`);

const memberA = await generateKeyPairSigner();
const memberB = await generateKeyPairSigner();
const members = [memberA, memberB];
const wallets = [memberA.address, memberB.address];
console.log(`  members   ${wallets.join(" and ")}`);

// --- create + join + fund -----------------------------------------------------
const createdAt = Math.floor(Date.now() / 1000);
const startTs = createdAt + JOIN_SECS;
const termEnd = startTs + TERM_SECS;
const pactId = BigInt(Math.floor(Date.now() / 1000)) * 1000n + 7n;

const createIx = await getCreatePactInstructionAsync({
  creator: memberA,
  feePayer: authority,
  mint,
  pactId,
  template: 3, // Demo Sprint
  startTs,
  termEnd,
  minDeposit: PRINCIPAL,
  minMembers: 2,
  maxMembers: 4,
  yieldRate: 111_111_111n,
  reserveSkimBps: 1_000,
  quorumBps: 5_000,
  completionBps: 8_000,
  waiverVoteSecs: 60n,
  maxWaivers: 1,
});
await sendTransaction(rpc, authority, [createIx], "create_pact");

const [pactAddress] = await findPactPda({ creator: memberA.address, pactId });
const [vault] = await findVaultPda({ pact: pactAddress });
const [reserve] = await findReservePda({ pact: pactAddress });
console.log(`  pact      ${pactAddress}`);

for (const member of members) {
  const joinIx = await getJoinPactInstructionAsync({ memberOwner: member, feePayer: authority, pact: pactAddress, mint });
  await sendTransaction(rpc, authority, [joinIx], `join_pact ${member.address.slice(0, 6)}…`);
}

for (const member of members) {
  const [memberAta] = await findAssociatedTokenPda({ owner: member.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  await sendTransaction(
    rpc,
    authority,
    [await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: authority, owner: member.address, mint })],
    "ensure member USDC account",
  );
  await sendTransaction(
    rpc,
    authority,
    [getMintToCheckedInstruction({ mint, token: memberAta, mintAuthority: authority, amount: PRINCIPAL, decimals: USDC_DECIMALS })],
    `fund ${formatUsdc(PRINCIPAL)} test USDC`,
  );
  const [memberAddress] = await findMemberPda({ pact: pactAddress, memberOwner: member.address });
  const [inbox] = await findInboxPda({ member: memberAddress });
  await sendTransaction(
    rpc,
    authority,
    [getTransferCheckedInstruction({ source: memberAta, mint, destination: inbox, authority: member, amount: PRINCIPAL, decimals: USDC_DECIMALS })],
    "deposit into inbox",
  );
  await sendTransaction(
    rpc,
    authority,
    [await getReconcileDepositInstructionAsync({ pact: pactAddress, member: memberAddress, mint })],
    `reconcile_deposit ${member.address.slice(0, 6)}…`,
  );
}

let pact = await requirePact(rpc, pactAddress);
assert(pact.status === 0, `pact status ${pact.status}, expected Open`);
assert(pact.fundedCount === 2, `funded_count ${pact.fundedCount}, expected 2`);

// --- join window closes: start -------------------------------------------------
await sleepUntil(startTs + 2, "join window closes");
await sendTransaction(rpc, authority, [getStartPactInstruction({ pact: pactAddress })], "start_pact");
pact = await requirePact(rpc, pactAddress);
assert(pact.status === 1, `pact status ${pact.status}, expected Active`);
console.log(`  started   start_ts ${pact.startTs}, last_accrual_ts ${pact.lastAccrualTs}`);

// --- accruals across the term --------------------------------------------------
await sleepUntil(termEnd - Math.floor(TERM_SECS / 3), "first accrual window");
await sendTransaction(rpc, authority, [await getAccrueYieldInstructionAsync({ pact: pactAddress, mint })], "accrue_yield (mid-term)");

await sleepUntil(termEnd + 2, "term ends");
await sendTransaction(rpc, authority, [await getAccrueYieldInstructionAsync({ pact: pactAddress, mint })], "accrue_yield (term end)");

pact = await requirePact(rpc, pactAddress);
assert(pact.lastAccrualTs === pact.termEnd, `last_accrual_ts ${pact.lastAccrualTs}, expected term_end ${pact.termEnd}`);
const vaultBeforeClaim = await tokenBalance(rpc, vault);
const reserveBeforeClaim = await tokenBalance(rpc, reserve);
const yieldTransferred = vaultBeforeClaim - PRINCIPAL * 2n;
assert(yieldTransferred > 0n, "no yield accrued into the vault");
console.log(`  accrued   vault ${formatUsdc(vaultBeforeClaim)}, reserve ${formatUsdc(reserveBeforeClaim)}, index ${pact.yieldIndex}`);

// --- finalize + claim ----------------------------------------------------------
await sendTransaction(rpc, authority, [await getFinalizePactInstructionAsync({ pact: pactAddress, mint })], "finalize_pact");
pact = await requirePact(rpc, pactAddress);
assert(pact.status === 2, `pact status ${pact.status}, expected Matured`);
assert(pact.completionMet, "completion_met false, expected true (2 of 2 funded)");
assert(pact.completionPool === reserveBeforeClaim, `completion_pool ${pact.completionPool}, expected reserve ${reserveBeforeClaim}`);
console.log(`  matured   completion_met ${pact.completionMet}, completion_pool ${formatUsdc(pact.completionPool)}`);

const destinations = await Promise.all(
  members.map((m) => findAssociatedTokenPda({ owner: m.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }).then(([ata]) => ata)),
);
const before = await Promise.all(destinations.map((ata) => tokenBalance(rpc, ata)));

for (const [index, member] of members.entries()) {
  const [memberAddress] = await findMemberPda({ pact: pactAddress, memberOwner: member.address });
  const claimIx = await getClaimMaturedInstructionAsync({ pact: pactAddress, member: memberAddress, mint, destination: destinations[index] });
  await sendTransaction(rpc, authority, [claimIx], `claim_matured ${member.address.slice(0, 6)}…`);
  const record = await requireMember(rpc, memberAddress);
  assert(record.data.status === 4, `member status ${record.data.status}, expected Claimed (4)`);
}

// --- assertions ----------------------------------------------------------------
const after = await Promise.all(destinations.map((ata) => tokenBalance(rpc, ata)));
const vaultAfter = await tokenBalance(rpc, vault);
const reserveAfter = await tokenBalance(rpc, reserve);

const expectedOwed = members.map((_, i) => (PRINCIPAL * pact.yieldIndex) / SCALE);
const expectedShare = members.map(() => (pact.completionPool * PRINCIPAL) / pact.totalWeight);
const paid = after.map((balance, i) => balance - before[i]);
const expectedPaid = members.map((_, i) => PRINCIPAL + expectedOwed[i] + expectedShare[i]);

for (const i of [0, 1]) {
  assert(
    paid[i] === expectedPaid[i],
    `member ${i} paid ${paid[i]}, expected principal ${PRINCIPAL} + interest ${expectedOwed[i]} + completion ${expectedShare[i]} = ${expectedPaid[i]}`,
  );
}

// Vault must drain completely (both members claimed); the reserve may keep
// floor-rounding dust only, bounded by the member count.
const reserveDust = reserveBeforeClaim - expectedShare[0] - expectedShare[1];
assert(vaultAfter === 0n, `vault ${vaultAfter} not drained`);
assert(reserveDust >= 0n && reserveDust < 2n, `reserve dust ${reserveDust}, expected < 2 units`);
assert(reserveAfter === reserveDust, `reserve ${reserveAfter}, expected dust ${reserveDust}`);

// Solvency: everything paid out comes from principal + yield actually transferred.
const totalPaid = paid.reduce((sum, value) => sum + value, 0n);
assert(
  totalPaid <= PRINCIPAL * 2n + yieldTransferred + reserveBeforeClaim,
  `paid ${totalPaid} exceeds principal ${PRINCIPAL * 2n} + yield ${yieldTransferred} + reserve ${reserveBeforeClaim}`,
);

console.log(`\nLifecycle passed on ${CLUSTER} (real clock)`);
console.log(`  member 1  paid ${formatUsdc(paid[0])} = principal + ${formatUsdc(expectedOwed[0])} interest + ${formatUsdc(expectedShare[0])} completion`);
console.log(`  member 2  paid ${formatUsdc(paid[1])} = principal + ${formatUsdc(expectedOwed[1])} interest + ${formatUsdc(expectedShare[1])} completion`);
console.log(`  vault     0.00 USDC (drained), reserve ${formatUsdc(reserveAfter)} (rounding dust)`);
console.log(`  completion ${pact.completionMet ? "met" : "missed"} — ${pact.fundedCount + pact.waivedCount}/${pact.startCount} counted at ${pact.completionBps}/${BPS} bps`);
console.log(`\nExplorer:`);
console.log(explorerLines({ program: PACT_PROGRAM_ADDRESS, pact: pactAddress, vault, reserve }));

// --- helpers -------------------------------------------------------------------
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    console.error(`LIFECYCLE FAILED: ${message}`);
    process.exit(1);
  }
}

async function requirePact(client: any, address: string) {
  const account = await fetchMaybePact(client, address);
  assert(account.exists, `pact ${address} not found`);
  return account.data;
}

async function requireMember(client: any, address: string) {
  const account = await fetchMaybeMember(client, address);
  assert(account.exists, `member ${address} not found`);
  return account;
}

async function tokenBalance(client: any, tokenAccount: string): Promise<bigint> {
  const account = await fetchMaybeToken(client, tokenAccount);
  return account.exists ? account.data.amount : 0n;
}

async function sleepUntil(unixSeconds: number, label: string) {
  let remaining = unixSeconds - Math.floor(Date.now() / 1000);
  if (remaining <= 0) return;
  console.log(`  waiting   ${remaining}s until ${label}`);
  while (remaining > 0) {
    await sleep(Math.min(remaining, 10) * 1000);
    remaining = unixSeconds - Math.floor(Date.now() / 1000);
  }
  // One extra second so the cluster clock is unambiguously past the boundary.
  await sleep(1_000);
  console.log(`  ok        ${label}`);
}
