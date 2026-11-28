// Batch 7 proof: a permissionless crank takes a Demo Sprint pact all the way to
// Matured and pays both members, with no member ever signing.
//
//   pnpm devnet:seed
//   pnpm devnet:crank
//
// The crank logic itself is `apps/web/lib/pact/crank.ts` - the same function the
// `/api/crank` route calls. Members only sign join/fund here; after that every
// instruction (start, accrue, finalize, claim) is signed by the crank key alone.
import {
  AccountRole,
  generateKeyPairSigner,
  getU32Encoder,
  getU64Encoder,
  type Address,
  type Instruction,
  type TransactionSigner,
} from "@solana/kit";
import {
  fetchMaybeToken,
  findAssociatedTokenPda,
  getCreateAssociatedTokenIdempotentInstructionAsync,
  getMintToCheckedInstruction,
  TOKEN_PROGRAM_ADDRESS,
} from "@solana-program/token";
import { createPact, depositToInbox, joinPact } from "../../apps/web/lib/pact/actions.ts";
import { crankPact, type CrankStep } from "../../apps/web/lib/pact/crank.ts";
import { createRpc, loadPact } from "../../apps/web/lib/pact/read.ts";
import { TEMPLATES } from "../../apps/web/lib/pact/templates.ts";
import { RPC_URL, USDC_DECIMALS, formatUsdc, loadAuthoritySigner, readState, sendTransaction, sleep } from "./lib.ts";

const DEMO = TEMPLATES.find((template) => template.id === 3)!;
const ACCRUAL_GAP_SECS = 10;
const TIMEOUT_MS = 240_000;

const state = readState();
if (!state) {
  console.error("No scripts/devnet/devnet.json. Run `pnpm devnet:seed` first.");
  process.exit(1);
}
const rpc = createRpc(RPC_URL);
const authority = await loadAuthoritySigner();
const mint = state.mint.address as Address;
const crank = { rpc, signer: authority };

const memberA = await generateKeyPairSigner();
const memberB = await generateKeyPairSigner();
const members = [memberA, memberB];
console.log(`Pact crank on devnet (${RPC_URL})`);
console.log(`  crank key ${authority.address}`);
console.log(`  members   ${memberA.address} and ${memberB.address}`);

for (const member of members) {
  await sendSol(authority, member.address, 40_000_000n);
  await mintUsdc(member.address, DEMO.minDepositBase * 2n);
}

const created = await createPact({ rpc, signer: memberA }, DEMO, mint);
assert(created.pactAddress, "createPact returned no address");
const pactAddress = created.pactAddress;
for (const member of members) await joinPact({ rpc, signer: member }, pactAddress, mint);
for (const member of members) {
  await depositToInbox({ rpc, signer: member }, pactAddress, member.address, mint, DEMO.minDepositBase);
}
console.log(`  pact      ${pactAddress}`);

const atas = await Promise.all(members.map((member) => ataFor(member.address)));
const balancesAfterFunding = await Promise.all(atas.map((ata) => tokenBalance(ata)));

// --- let the crank do everything from here on ---------------------------------
const deadline = Date.now() + TIMEOUT_MS;
let maturedSnapshot: Awaited<ReturnType<typeof loadPact>> = null;
let settlementSnapshot: Awaited<ReturnType<typeof loadPact>> = null;
let finalizeSeen = false;
const stepLog: CrankStep[] = [];

while (Date.now() < deadline) {
  const result = await crankPact(crank, pactAddress, { accrualGapSecs: ACCRUAL_GAP_SECS });
  for (const step of result.steps) {
    stepLog.push(step);
    console.log(`  ${new Date().toISOString().slice(11, 19)}  ${step.action.padEnd(13)} ${step.detail}`);
  }

  const snapshot = await loadPact(rpc, pactAddress, null);
  if (!snapshot) throw new Error("pact vanished");

  if (snapshot.pact.status === 2 && !finalizeSeen) {
    finalizeSeen = true;
    maturedSnapshot = snapshot;
    console.log(`  matured   completion_met=${snapshot.pact.completionMet} pool=${formatUsdc(snapshot.pact.completionPool)}`);
  }

  const settled = snapshot.pact.status === 2 && snapshot.members.every((member) => member.status === 4);
  if (settled) {
    settlementSnapshot = snapshot;
    break;
  }
  await sleep(3_000);
}

assert(settlementSnapshot, "crank did not settle the pact before the timeout");
assert(maturedSnapshot, "crank never matured the pact");

// --- assertions ----------------------------------------------------------------
const final = settlementSnapshot;
assert(final.pact.status === 2, `pact status ${final.pact.status}, expected Matured`);
assert(final.pact.completionMet, "completion_met false (2 of 2 funded members should pass 80%)");
assert(final.pact.completionPool > 0n, "completion pool is zero: reserve skim never landed");
assert(final.members.every((member) => member.status === 4), "not every member was paid");

const balancesAfterClaim = await Promise.all(atas.map((ata) => tokenBalance(ata)));
const vault = await vaultBalance(pactAddress);
const reserve = await reserveBalance(pactAddress);
const paid = balancesAfterClaim.map((balance, index) => balance - balancesAfterFunding[index]);

for (const member of final.members) {
  const index = members.findIndex((signer) => signer.address === member.owner);
  assert(index >= 0, `paid member ${member.owner} is not one of the test wallets`);
  const principal = DEMO.minDepositBase;
  const expected = principal + member.interest + member.bonus + member.completionShare;
  assert(
    paid[index] === expected,
    `member ${index} paid ${paid[index]}, expected principal ${principal} + interest ${member.interest} + bonus ${member.bonus} + completion ${member.completionShare} = ${expected}`,
  );
}

const dust = reserve;
assert(vault === 0n, `vault ${vault} not drained`);
assert(dust < 2n, `reserve kept ${dust} units, expected rounding dust < member count`);
assert(
  stepLog.some((step) => step.action === "start_pact") &&
    stepLog.some((step) => step.action === "finalize_pact") &&
    stepLog.filter((step) => step.action === "claim_matured").length === 2,
  "crank did not run start -> finalize -> claim",
);

console.log(`\nCrank passed on devnet`);
console.log(`  steps        ${stepLog.filter((step) => step.action !== "idle").map((step) => step.action).join(" -> ")}`);
console.log(`  members paid ${paid.map((amount) => formatUsdc(amount, { precise: true })).join(" and ")}`);
console.log(`  vault ${formatUsdc(vault)} (drained), reserve ${formatUsdc(dust)} (dust)`);
console.log(`  no member signed after funding; the crank paid every fee`);
console.log(`  pact ${pactAddress}`);

// --- helpers -------------------------------------------------------------------
async function ataFor(owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return ata;
}

async function tokenBalance(tokenAccount: Address): Promise<bigint> {
  const account = await fetchMaybeToken(rpc, tokenAccount);
  return account.exists ? account.data.amount : 0n;
}

async function vaultBalance(pact: Address): Promise<bigint> {
  const { findVaultPda } = await import("@pact/client");
  const [vault] = await findVaultPda({ pact });
  return tokenBalance(vault);
}

async function reserveBalance(pact: Address): Promise<bigint> {
  const { findReservePda } = await import("@pact/client");
  const [reserve] = await findReservePda({ pact });
  return tokenBalance(reserve);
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

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    console.error(`CRANK FAILED: ${message}`);
    process.exit(1);
  }
}
