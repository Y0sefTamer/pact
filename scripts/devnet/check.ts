// Batch 5 devnet check: create -> join -> reconcile with the generated client.
//
//   pnpm devnet:seed   # once, writes scripts/devnet/devnet.json
//   pnpm devnet:check
//
// Every program call below comes from `@pact/client` (Codama output from the
// Anchor IDL); nothing here hand-builds instruction data. The only other pieces
// are SPL Token plumbing (@solana-program/token) for the plain transfer into a
// member inbox, which is exactly how the app funds a deposit.
//
// Two throwaway member keypairs are generated per run and never need SOL: the
// seeded authority is the fee payer, so this also exercises the
// member_owner + separate fee_payer signature shape the program requires.
import { generateKeyPairSigner } from "@solana/kit";
import {
  PACT_PROGRAM_ADDRESS,
  fetchMaybeMember,
  fetchMaybePact,
  findInboxPda,
  findMemberPda,
  findPactPda,
  findVaultPda,
  getCreatePactInstructionAsync,
  getJoinPactInstructionAsync,
  getReconcileDepositInstructionAsync,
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
  EXPLORER,
  RPC_URL,
  USDC_DECIMALS,
  explorerLines,
  formatUsdc,
  loadAuthoritySigner,
  readState,
  rpcClient,
  sendTransaction,
  toBase,
} from "./lib.ts";

const CHECK = {
  // A fresh pact per run keeps reruns independent; override to reuse one.
  pactId: process.env.PACT_CHECK_PACT_ID ? BigInt(process.env.PACT_CHECK_PACT_ID) : BigInt(Math.floor(Date.now() / 1000)),
  template: 0,
  joinWindowSecs: 60 * 60,
  termSecs: 60 * 60,
  minDeposit: toBase(10),
  minMembers: 2,
  maxMembers: 4,
  // Same ~8% APR the seed uses: 0.08 * SCALE / seconds-per-year, floored.
  yieldRate: BigInt(Math.floor((0.08 * 1e12) / 31_536_000)),
  reserveSkimBps: 1_000,
  quorumBps: 6_000,
  completionBps: 8_000,
  waiverVoteSecs: 60 * 60,
  maxWaivers: 1,
};

const state = readState();
if (!state) {
  console.error("No scripts/devnet/devnet.json. Run `pnpm devnet:seed` first.");
  process.exit(1);
}

const rpc = rpcClient();
const authority = await loadAuthoritySigner();
const mint: string = state.mint.address;

console.log(`Pact devnet check (${CLUSTER})`);
console.log(`  rpc       ${RPC_URL}`);
console.log(`  program   ${PACT_PROGRAM_ADDRESS}`);
console.log(`  mint      ${mint}`);
console.log(`  fee payer ${authority.address}`);

// 1) create_pact — the creator is one of the two members, so the pact PDA is
//    owned by a real participant (and the authority only pays).
const memberA = await generateKeyPairSigner();
const memberB = await generateKeyPairSigner();
console.log(`  members   ${memberA.address} (creator) and ${memberB.address}`);

const now = Math.floor(Date.now() / 1000);
const startTs = now + CHECK.joinWindowSecs;
const termEnd = startTs + CHECK.termSecs;

const createIx = await getCreatePactInstructionAsync({
  creator: memberA,
  feePayer: authority,
  mint,
  pactId: CHECK.pactId,
  template: CHECK.template,
  startTs,
  termEnd,
  minDeposit: CHECK.minDeposit,
  minMembers: CHECK.minMembers,
  maxMembers: CHECK.maxMembers,
  yieldRate: CHECK.yieldRate,
  reserveSkimBps: CHECK.reserveSkimBps,
  quorumBps: CHECK.quorumBps,
  completionBps: CHECK.completionBps,
  waiverVoteSecs: CHECK.waiverVoteSecs,
  maxWaivers: CHECK.maxWaivers,
});
await sendTransaction(rpc, authority, [createIx], "create_pact");

const [pactAddress] = await findPactPda({ creator: memberA.address, pactId: CHECK.pactId });
const [vault] = await findVaultPda({ pact: pactAddress });
assert(await fetchMaybePact(rpc, pactAddress), `pact ${pactAddress} missing after create_pact`);

// 2) join_pact for both members. The inbox token account is created by the
//    program; join needs no SOL from the member, only its signature.
for (const member of [memberA, memberB]) {
  const joinIx = await getJoinPactInstructionAsync({ memberOwner: member, feePayer: authority, pact: pactAddress, mint });
  await sendTransaction(rpc, authority, [joinIx], `join_pact ${member.address.slice(0, 6)}…`);
}

// 3) Fund each inbox with a plain, signed token transfer — the same shape the
//    Pollar-sponsored transfer takes in the app (AGENTS.md 4.5).
for (const member of [memberA, memberB]) {
  const [memberAta] = await findAssociatedTokenPda({ owner: member.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  await sendTransaction(
    rpc,
    authority,
    [
      await getCreateAssociatedTokenIdempotentInstructionAsync({
        payer: authority,
        owner: member.address,
        mint,
      }),
    ],
    "create member USDC account",
  );
  await sendTransaction(
    rpc,
    authority,
    [getMintToCheckedInstruction({ mint, token: memberAta, mintAuthority: authority, amount: CHECK.minDeposit, decimals: USDC_DECIMALS })],
    `mint ${formatUsdc(CHECK.minDeposit)} to member`,
  );
  const [inbox] = await findInboxPda({ member: (await findMemberPda({ pact: pactAddress, memberOwner: member.address }))[0] });
  await sendTransaction(
    rpc,
    authority,
    [getTransferCheckedInstruction({ source: memberAta, mint, destination: inbox, authority: member, amount: CHECK.minDeposit, decimals: USDC_DECIMALS })],
    "deposit into inbox",
  );
}

// 4) reconcile_deposit is permissionless; the authority pays, the inbox decides
//    whose principal is credited.
for (const member of [memberA, memberB]) {
  const [memberAddress] = await findMemberPda({ pact: pactAddress, memberOwner: member.address });
  const reconcileIx = await getReconcileDepositInstructionAsync({ pact: pactAddress, member: memberAddress, mint });
  await sendTransaction(rpc, authority, [reconcileIx], `reconcile_deposit ${member.address.slice(0, 6)}…`);
}

// 5) Assert the on-chain result.
const pact = await requirePact(rpc, pactAddress);
const memberARecord = await requireMember(rpc, (await findMemberPda({ pact: pactAddress, memberOwner: memberA.address }))[0]);
const memberBRecord = await requireMember(rpc, (await findMemberPda({ pact: pactAddress, memberOwner: memberB.address }))[0]);
const vaultBalance = await tokenBalance(rpc, vault);
const inboxA = await tokenBalance(rpc, (await findInboxPda({ member: memberARecord.address }))[0]);
const inboxB = await tokenBalance(rpc, (await findInboxPda({ member: memberBRecord.address }))[0]);

assert(pact.memberCount === 2, `member_count ${pact.memberCount}, expected 2`);
assert(pact.fundedCount === 2, `funded_count ${pact.fundedCount}, expected 2`);
assert(pact.totalWeight === CHECK.minDeposit * 2n, `total_weight ${pact.totalWeight}, expected ${CHECK.minDeposit * 2n}`);
assert(memberARecord.data.principal === CHECK.minDeposit, `creator principal ${memberARecord.data.principal}`);
assert(memberBRecord.data.principal === CHECK.minDeposit, `member principal ${memberBRecord.data.principal}`);
assert(vaultBalance === CHECK.minDeposit * 2n, `vault ${vaultBalance}, expected ${CHECK.minDeposit * 2n}`);
assert(inboxA === 0n && inboxB === 0n, `inboxes not drained (${inboxA}, ${inboxB})`);

console.log(`\ncreate -> join -> reconcile passed on ${CLUSTER}`);
console.log(`  pact status      ${pact.status}`);
console.log(`  members funded   ${pact.fundedCount}/${pact.memberCount}`);
console.log(`  vault balance    ${formatUsdc(vaultBalance)}`);
console.log(`  yield source     ${formatUsdc(await tokenBalance(rpc, state.config.yieldSrc))}`);
console.log(`  join closes      ${new Date(startTs * 1000).toISOString()}`);
console.log(`  term ends        ${new Date(termEnd * 1000).toISOString()}`);
console.log(`\nExplorer:`);
console.log(
  explorerLines({
    program: PACT_PROGRAM_ADDRESS,
    pact: pactAddress,
    vault,
    creator: memberA.address,
    memberB: memberB.address,
  }),
);
console.log(`  pact explorer: ${EXPLORER(pactAddress)}`);

// Helpers ---------------------------------------------------------------------

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    console.error(`CHECK FAILED: ${message}`);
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
