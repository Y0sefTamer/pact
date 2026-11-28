// Batch 6 verification: drives the app's own action/read modules against
// devnet, exactly as the buttons do, with two fresh member keypairs.
//
//   pnpm devnet:seed      # once
//   pnpm devnet:ui
//
// A headless shell cannot run Phantom, so this script stands in for the two
// wallet clicks: it imports `apps/web/lib/pact/{actions,read}` - the same code
// the React components call - and signs with local keypairs. Everything the UI
// shows (dashboard interest, early-exit refund, waiver cost line) is asserted
// from the same snapshot functions the screens use.
import {
  AccountRole,
  getU32Encoder,
  getU64Encoder,
  generateKeyPairSigner,
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import { getAccrueYieldInstructionAsync, getStartPactInstruction } from "@pact/client";
import {
  fetchMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { createPact, depositToInbox, earlyExit, joinPact, requestWaiver, voteWaiver } from "../../apps/web/lib/pact/actions.ts";
import { createRpc, loadPact } from "../../apps/web/lib/pact/read.ts";
import { TEMPLATES } from "../../apps/web/lib/pact/templates.ts";
import { RPC_URL, USDC_DECIMALS, formatUsdc, loadAuthoritySigner, readState, sendTransaction, sleep } from "./lib.ts";

const DEMO = TEMPLATES.find((template) => template.id === 3)!;

const state = readState();
if (!state) {
  console.error("No scripts/devnet/devnet.json. Run `pnpm devnet:seed` first.");
  process.exit(1);
}
const rpc = createRpc(RPC_URL);
const authority = await loadAuthoritySigner();
const mint = state.mint.address as Address;

const memberA = await generateKeyPairSigner();
const memberB = await generateKeyPairSigner();
console.log(`Pact app flow on devnet (${RPC_URL})`);
console.log(`  members ${memberA.address} and ${memberB.address}`);

for (const member of [memberA, memberB]) {
  await sendSol(authority, member.address, 60_000_000n); // 0.06 SOL for fees
  await mintUsdc(member.address, DEMO.minDepositBase * 3n);
}

// --- 1. early exit -------------------------------------------------------------
console.log(`\n[1/2] early exit`);
const exitCtx = { rpc, signer: memberA };
const { pactAddress: exitPact } = await createPact(exitCtx, DEMO, mint);
assert(exitPact, "createPact returned no address");
await joinAndFund(exitPact, [memberA, memberB]);
await accrueAndRead(exitPact, memberA);
const beforeExit = await tokenBalance(await ataFor(memberA.address));

await earlyExit({ rpc, signer: memberA }, exitPact, mint);
const afterExit = await tokenBalance(await ataFor(memberA.address));
assert(
  afterExit - beforeExit === DEMO.minDepositBase,
  `early exit paid ${afterExit - beforeExit}, expected exactly the ${DEMO.minDepositBase} principal`,
);
const stayer = await loadPact(rpc, exitPact, memberB.address);
assert(stayer?.myMember, "stayer member missing");
assert(stayer.myMember.bonus > 0n, "stayer bonus did not grow from the forfeited interest");
console.log(
  `  member A got ${formatUsdc(afterExit - beforeExit)} back (exactly principal); B's bonus is now ${formatUsdc(stayer.myMember.bonus, { precise: true })}`,
);

// --- 2. waiver -----------------------------------------------------------------
console.log(`\n[2/2] hardship waiver`);
const waiveCtx = { rpc, signer: memberA };
const { pactAddress: waiverPact } = await createPact(waiveCtx, DEMO, mint);
assert(waiverPact, "createPact returned no address");
await joinAndFund(waiverPact, [memberA, memberB]);
const requesterInterest = await accrueAndRead(waiverPact, memberA);
const beforeWaiver = await tokenBalance(await ataFor(memberA.address));

await requestWaiver({ rpc, signer: memberA }, waiverPact, 2);
const voterView = await loadPact(rpc, waiverPact, memberB.address);
const waiver = voterView?.waivers[0];
assert(waiver, "waiver request not visible to the other member");
const expectedCost = (requesterInterest * 7_000n) / 10_000n;
assert(
  waiver.costToViewer === expectedCost,
  `voter cost line is ${waiver.costToViewer}, expected 70% of the requester's interest (${expectedCost})`,
);
assert(!waiver.votedByViewer, "voter should not have voted yet");
console.log(
  `  voter card: ${waiver.quorumPercent}% needed, ${waiver.progressPercent}% so far, costs ${formatUsdc(waiver.costToViewer, { precise: true })} of the voter's bonus`,
);

await voteWaiver({ rpc, signer: memberB }, waiverPact, memberA.address, mint);
const requesterView = await loadPact(rpc, waiverPact, memberA.address);
assert(requesterView?.myMember, "requester member missing after the vote");
assert(requesterView.myMember.status === 3, `requester status ${requesterView.myMember.status}, expected Waived (3)`);
const afterWaiver = await tokenBalance(await ataFor(memberA.address));
assert(
  afterWaiver - beforeWaiver === DEMO.minDepositBase + requesterInterest,
  `waiver paid ${afterWaiver - beforeWaiver}, expected principal ${DEMO.minDepositBase} + interest ${requesterInterest}`,
);
const stayerView = await loadPact(rpc, waiverPact, memberB.address);
assert(stayerView?.myMember, "stayer member missing");
// A waiver is the one exit where stayers get no bonus: that missing 0.7F is
// exactly the cost the voter card quotes.
assert(
  stayerView.myMember.bonus === 0n,
  `stayer bonus ${stayerView.myMember.bonus}, expected 0 after a waiver (no forfeit to share)`,
);
assert(stayerView.myMember.interest > 0n, "stayer's own interest should be untouched");
console.log(
  `  member A left with ${formatUsdc(afterWaiver - beforeWaiver, { precise: true })} = principal + ${formatUsdc(requesterInterest, { precise: true })} interest`,
);
console.log(
  `  member B kept ${formatUsdc(stayerView.myMember.interest, { precise: true })} of interest and gave up ${formatUsdc(expectedCost, { precise: true })} of bonus — the cost the card showed`,
);

console.log(`\nApp flow passed on devnet`);
console.log(`  early-exit pact ${exitPact}`);
console.log(`  waiver pact     ${waiverPact}`);
console.log(`  dashboard reads, early exit, waiver request and voter cost all match on-chain state`);

// --- helpers -------------------------------------------------------------------
async function joinAndFund(pact: Address, members: TransactionSigner[]) {
  for (const member of members) {
    await joinPact({ rpc, signer: member }, pact, mint);
  }
  for (const member of members) {
    await depositToInbox({ rpc, signer: member }, pact, member.address, mint, DEMO.minDepositBase);
  }

  const snapshot = await loadPact(rpc, pact, null);
  assert(snapshot, "pact missing after funding");
  await sleepUntil(snapshot.pact.startTs + 2);
  await sendTransaction(rpc, authority, [getStartPactInstruction({ pact })], "start_pact");
  await sleep(4_000);
  const accrue = await getAccrueYieldInstructionAsync({ pact, mint });
  await sendTransaction(rpc, authority, [accrue], "accrue_yield");
}

/** Reads the requester's interest through the dashboard snapshot. */
async function accrueAndRead(pact: Address, member: TransactionSigner): Promise<bigint> {
  const snapshot = await loadPact(rpc, pact, member.address);
  assert(snapshot?.myMember, "member missing from dashboard snapshot");
  assert(snapshot.myMember.interest > 0n, "dashboard shows no interest after accrual");
  return snapshot.myMember.interest;
}

async function ataFor(owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return ata;
}

async function tokenBalance(tokenAccount: Address): Promise<bigint> {
  const account = await fetchMaybeToken(rpc, tokenAccount);
  return account.exists ? account.data.amount : 0n;
}

async function mintUsdc(owner: Address, amount: bigint) {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  await sendTransaction(
    rpc,
    authority,
    [await getCreateAssociatedTokenIdempotentInstructionAsync({ payer: authority, owner, mint })],
    "create member USDC account",
  );
  await sendTransaction(
    rpc,
    authority,
    [getMintToCheckedInstruction({ mint, token: ata, mintAuthority: authority, amount, decimals: USDC_DECIMALS })],
    "mint test USDC",
  );
}

/** Plain devnet SOL transfer, so the test wallets can pay their own fees. */
async function sendSol(from: TransactionSigner, to: Address, lamports: bigint) {
  const data = new Uint8Array(12);
  data.set(getU32Encoder().encode(2), 0);
  data.set(getU64Encoder().encode(lamports), 4);
  const instruction: Instruction = {
    programAddress: "11111111111111111111111111111111",
    accounts: [
      { address: from.address, role: AccountRole.WRITABLE_SIGNER },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data,
  };
  await sendTransaction(rpc, from, [instruction], "fund member with devnet SOL");
}

async function sleepUntil(unixSeconds: number) {
  let remaining = unixSeconds - Math.floor(Date.now() / 1000);
  if (remaining > 0) console.log(`  waiting ${remaining}s for the join window`);
  while (remaining > 0) {
    await sleep(Math.min(remaining, 10) * 1000);
    remaining = unixSeconds - Math.floor(Date.now() / 1000);
  }
  await sleep(1_000);
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    console.error(`UI FLOW FAILED: ${message}`);
    process.exit(1);
  }
}

