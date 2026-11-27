// Batch 5 devnet seed: mock USDC mint, Config + funded yield source, one demo pact.
//
//   pnpm devnet:seed
//
// Re-running is safe: an existing mint, config and demo pact are reused, and the
// yield source is only topped up to the target balance. All addresses are public
// and written to scripts/devnet/devnet.json (and README.md).
import { execFileSync } from "node:child_process";
import { fetchEncodedAccount } from "@solana/kit";
import {
  decodeConfig,
  decodePact,
  findConfigPda,
  findPactPda,
  findReservePda,
  findVaultPda,
  findYieldSrcPda,
  getCreatePactInstructionAsync,
  getInitConfigInstructionAsync,
  PACT_PROGRAM_ADDRESS,
} from "@pact/client";
import {
  fetchMaybeMint,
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
  writeState,
} from "./lib.ts";

const DEMO = {
  pactId: BigInt(process.env.PACT_DEMO_PACT_ID ?? 1),
  template: 0, // Group Trip
  joinWindowSecs: Number(process.env.PACT_DEMO_JOIN_SECS ?? 7 * 24 * 60 * 60),
  termSecs: Number(process.env.PACT_DEMO_TERM_SECS ?? 30 * 24 * 60 * 60),
  minDeposit: toBase(Number(process.env.PACT_DEMO_MIN_DEPOSIT ?? 10)),
  minMembers: 2,
  maxMembers: 8,
  // ~8% APR: 0.08 * SCALE / seconds-per-year, floored.
  yieldRate: BigInt(Math.floor((0.08 * 1e12) / 31_536_000)),
  reserveSkimBps: 1_000,
  quorumBps: 6_000,
  completionBps: 8_000,
  waiverVoteSecs: 2 * 24 * 60 * 60,
  maxWaivers: 1,
};

const AUTHORITY_USDC = Number(process.env.PACT_SEED_AUTHORITY_USDC ?? 100_000);
const YIELD_SRC_USDC = Number(process.env.PACT_SEED_YIELD_USDC ?? 5_000);

const rpc = rpcClient();
const authority = await loadAuthoritySigner();
const previous = readState() ?? {};

console.log(`Pact devnet seed`);
console.log(`  rpc        ${RPC_URL}`);
console.log(`  authority  ${authority.address}`);
console.log(`  program    ${PACT_PROGRAM_ADDRESS}`);

// 1) Mock USDC mint (6 decimals, SPL Token). Created with the spl-token CLI so
//    the mint authority stays the devnet wallet.
let mint = process.env.PACT_MINT ?? previous.mint?.address ?? "";
if (mint) {
  const existing = await fetchMaybeMint(rpc, mint);
  if (!existing.exists) {
    console.log(`  mint ${mint} not found on devnet, creating a new one`);
    mint = "";
  } else if (existing.data.decimals !== USDC_DECIMALS) {
    throw new Error(`mint ${mint} has ${existing.data.decimals} decimals, expected ${USDC_DECIMALS}`);
  } else if (mintAuthorityOf(existing.data) !== authority.address) {
    throw new Error(`mint ${mint} is not controlled by ${authority.address}; pass PACT_MINT=<yours>`);
  }
}

if (!mint) {
  const output = execFileSync(
    process.env.SPL_TOKEN_BIN ?? "spl-token",
    [
      "create-token",
      "--program-id",
      TOKEN_PROGRAM_ADDRESS,
      "--decimals",
      String(USDC_DECIMALS),
      "--mint-authority",
      authority.address,
      "--url",
      RPC_URL,
      "--output",
      "json",
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(output);
  // spl-token wraps its json in { commandName, commandOutput }; older builds
  // print the object directly.
  mint = parsed.commandOutput?.address ?? parsed.address ?? parsed.mint;
  if (!mint) throw new Error(`could not parse the mint address from spl-token output: ${output}`);
  console.log(`  created mock USDC mint ${mint}`);
} else {
  console.log(`  reusing mock USDC mint ${mint}`);
}

// 2) Config PDA + its PDA-owned yield source token account.
const [configPda] = await findConfigPda();
const [yieldSrcPda] = await findYieldSrcPda();
const config = await fetchMaybeConfig(rpc, configPda);
if (!config) {
  const instruction = await getInitConfigInstructionAsync({ authority, mint });
  await sendTransaction(rpc, authority, [instruction], "init_config");
} else if (config.mint !== mint) {
  throw new Error(
    `Config ${configPda} is already initialised with mint ${config.mint}, not ${mint}. ` +
      `Use the same mint (PACT_MINT) or delete scripts/devnet/devnet.json and seed a fresh config after resetting.`,
  );
}

// 3) Give the authority working USDC and keep the yield source topped up.
const [authorityAta] = await findAssociatedTokenPda({ owner: authority.address, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
const createAtaInstruction = await getCreateAssociatedTokenIdempotentInstructionAsync({
  payer: authority,
  owner: authority.address,
  mint,
});
await sendTransaction(rpc, authority, [createAtaInstruction], "ensure authority USDC account");

const authorityBalance = await tokenBalance(rpc, authorityAta);
if (authorityBalance < toBase(AUTHORITY_USDC)) {
  const mintInstruction = getMintToCheckedInstruction({
    mint,
    token: authorityAta,
    mintAuthority: authority,
    amount: toBase(AUTHORITY_USDC) - authorityBalance,
    decimals: USDC_DECIMALS,
  });
  await sendTransaction(rpc, authority, [mintInstruction], `top up authority to ${AUTHORITY_USDC} USDC`);
}

const yieldBalance = await tokenBalance(rpc, yieldSrcPda);
const yieldTarget = toBase(YIELD_SRC_USDC);
if (yieldBalance < yieldTarget) {
  const fundInstruction = getTransferCheckedInstruction({
    source: authorityAta,
    mint,
    destination: yieldSrcPda,
    authority,
    amount: yieldTarget - yieldBalance,
    decimals: USDC_DECIMALS,
  });
  await sendTransaction(rpc, authority, [fundInstruction], `fund yield_src with ${YIELD_SRC_USDC} USDC`);
}

// 4) One demo pact, joinable for a week and running for 30 days after that.
const [pactPda] = await findPactPda({ creator: authority.address, pactId: DEMO.pactId });
let pact = await fetchMaybePact(rpc, pactPda);
if (!pact) {
  const now = Math.floor(Date.now() / 1000);
  const startTs = now + DEMO.joinWindowSecs;
  const termEnd = startTs + DEMO.termSecs;
  const instruction = await getCreatePactInstructionAsync({
    creator: authority,
    feePayer: authority,
    mint,
    pactId: DEMO.pactId,
    template: DEMO.template,
    startTs,
    termEnd,
    minDeposit: DEMO.minDeposit,
    minMembers: DEMO.minMembers,
    maxMembers: DEMO.maxMembers,
    yieldRate: DEMO.yieldRate,
    reserveSkimBps: DEMO.reserveSkimBps,
    quorumBps: DEMO.quorumBps,
    completionBps: DEMO.completionBps,
    waiverVoteSecs: DEMO.waiverVoteSecs,
    maxWaivers: DEMO.maxWaivers,
  });
  await sendTransaction(rpc, authority, [instruction], "create_pact");
  pact = await fetchMaybePact(rpc, pactPda);
  if (!pact) throw new Error(`pact ${pactPda} was created but cannot be read back`);
} else {
  console.log(`  reusing demo pact ${pactPda}`);
}

const [vault] = await findVaultPda({ pact: pactPda });
const [reserve] = await findReservePda({ pact: pactPda });

const state = {
  cluster: CLUSTER,
  rpcUrl: RPC_URL,
  programId: PACT_PROGRAM_ADDRESS,
  authority: authority.address,
  mint: { address: mint, decimals: USDC_DECIMALS, symbol: "pUSDC", tokenProgram: TOKEN_PROGRAM_ADDRESS },
  config: { address: configPda, yieldSrc: yieldSrcPda, yieldBalance: String(await tokenBalance(rpc, yieldSrcPda)) },
  demoPact: {
    creator: authority.address,
    pactId: String(DEMO.pactId),
    address: pactPda,
    vault,
    reserve,
    template: pact.template,
    startTs: Number(pact.startTs),
    termEnd: Number(pact.termEnd),
    minDeposit: String(pact.minDeposit),
    vaultBalance: String(await tokenBalance(rpc, vault)),
  },
  seededAt: new Date().toISOString(),
};
writeState(state);

console.log(`\nAddresses (also in scripts/devnet/devnet.json):`);
console.log(
  explorerLines({
    program: PACT_PROGRAM_ADDRESS,
    mint,
    config: configPda,
    yieldSrc: yieldSrcPda,
    demoPact: pactPda,
    demoVault: vault,
    demoReserve: reserve,
  }),
);
console.log(`\nDemo pact: template ${pact.template}, ${formatUsdc(pact.minDeposit)} min deposit,`);
console.log(`  join window ends ${new Date(Number(pact.startTs) * 1000).toISOString()}`);
console.log(`  term ends       ${new Date(Number(pact.termEnd) * 1000).toISOString()}`);
console.log(`  yield source    ${formatUsdc(await tokenBalance(rpc, yieldSrcPda))}`);
console.log(`\nSeed complete. Next: pnpm devnet:check`);
console.log(`  config explorer: ${EXPLORER(configPda)}`);

// Small wrappers so the seeds above stay readable.
async function fetchMaybeConfig(client: any, address: string) {
  const account = await fetchEncodedAccount(client, address);
  return account.exists ? decodeConfig(account).data : null;
}

/** Kit encodes optional mint fields as { __option: "Some" | "None" }. */
function mintAuthorityOf(mint: any): string | null {
  return mint.mintAuthority?.__option === "Some" ? mint.mintAuthority.value : null;
}

async function fetchMaybePact(client: any, address: string) {
  const account = await fetchEncodedAccount(client, address);
  return account.exists ? decodePact(account).data : null;
}

async function tokenBalance(client: any, tokenAccount: string): Promise<bigint> {
  const account = await fetchMaybeToken(client, tokenAccount);
  return account.exists ? account.data.amount : 0n;
}
