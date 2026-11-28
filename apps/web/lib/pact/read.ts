// Read-side data layer: turns on-chain pact state into the numbers the UI shows
// ("principal", "interest so far", "your share of the group bonus").
//
// Framework-free on purpose: the same functions run in the browser, on the
// server, and in the devnet verification script.
import {
  createSolanaRpc,
  fetchEncodedAccount,
  getBase58Decoder,
  type Address,
  type EncodedAccount,
  type ReadonlyUint8Array,
} from "@solana/kit";
import {
  MEMBER_DISCRIMINATOR,
  PACT_PROGRAM_ADDRESS,
  WAIVER_REQUEST_DISCRIMINATOR,
  decodeConfig,
  decodeMember,
  decodeWaiverRequest,
  fetchMaybePact,
  fetchMaybeWaiverVote,
  findConfigPda,
  findMemberPda,
  findReservePda,
  findVaultPda,
  findVotePda,
  type MemberStatus,
  type PactStatus,
} from "@pact/client";
import { fetchMaybeMint, fetchMaybeToken } from "@solana-program/token";
import { RPC_URL, SCALE } from "./config.ts";

export type Rpc = ReturnType<typeof createSolanaRpc>;

export const createRpc = (url: string = RPC_URL) => createSolanaRpc(url);

export interface PactView {
  address: Address;
  creator: Address;
  pactId: bigint;
  mint: Address;
  template: number;
  status: PactStatus;
  startTs: number;
  termEnd: number;
  lastAccrualTs: number;
  minDeposit: bigint;
  minMembers: number;
  maxMembers: number;
  memberCount: number;
  fundedCount: number;
  startCount: number;
  waivedCount: number;
  maxWaivers: number;
  quorumBps: number;
  completionBps: number;
  completionMet: boolean;
  completionPool: bigint;
  totalWeight: bigint;
  yieldIndex: bigint;
  bonusIndex: bigint;
}

export interface MemberView {
  address: Address;
  owner: Address;
  principal: bigint;
  status: MemberStatus;
  joinedAt: number;
  /** Interest accrued for this member right now. */
  interest: bigint;
  /** Bonus earned from early leavers, right now. */
  bonus: bigint;
  /** Their share of the reserve if the group finishes (an estimate until maturity). */
  completionShare: bigint;
  /** principal + interest + bonus + completion share. */
  totalAtMaturity: bigint;
}

export interface WaiverView {
  address: Address;
  member: Address;
  owner: Address;
  reason: number;
  createdAt: number;
  expiresAt: number;
  eligibleWeight: bigint;
  yesWeight: bigint;
  executed: boolean;
  expired: boolean;
  /** What the requester would take home if this passes. */
  requesterPayout: bigint;
  requesterPrincipal: bigint;
  requesterInterest: bigint;
  /** The viewer's own bonus cost if they support it. */
  costToViewer: bigint;
  /** 0..100 of the weight needed for quorum. */
  progressPercent: number;
  quorumPercent: number;
  votedByViewer: boolean;
}

export interface PactSnapshot {
  pact: PactView;
  vault: bigint;
  reserve: bigint;
  members: MemberView[];
  waivers: WaiverView[];
  viewer: Address | null;
  myMember: MemberView | null;
}

export interface ConfigView {
  mint: Address;
  yieldSrc: Address;
}

/** Reads the singleton Config so the app never needs the mint in its env. */
export async function loadConfig(rpc: Rpc): Promise<ConfigView | null> {
  const [configAddress] = await findConfigPda();
  const account = await fetchEncodedAccount(rpc, configAddress);
  if (!account.exists) return null;
  const { data } = decodeConfig(account);
  return { mint: data.mint, yieldSrc: data.yieldSrc };
}

export async function loadPact(rpc: Rpc, pactAddress: Address, viewer: Address | null): Promise<PactSnapshot | null> {
  const maybePact = await fetchMaybePact(rpc, pactAddress);
  if (!maybePact.exists) return null;
  const account = maybePact.data;

  const pact: PactView = {
    address: pactAddress,
    creator: account.creator,
    pactId: account.pactId,
    mint: account.mint,
    template: account.template,
    status: account.status,
    startTs: Number(account.startTs),
    termEnd: Number(account.termEnd),
    lastAccrualTs: Number(account.lastAccrualTs),
    minDeposit: account.minDeposit,
    minMembers: account.minMembers,
    maxMembers: account.maxMembers,
    memberCount: account.memberCount,
    fundedCount: account.fundedCount,
    startCount: account.startCount,
    waivedCount: account.waivedCount,
    maxWaivers: account.maxWaivers,
    quorumBps: account.quorumBps,
    completionBps: account.completionBps,
    completionMet: account.completionMet,
    completionPool: account.completionPool,
    totalWeight: account.totalWeight,
    yieldIndex: account.yieldIndex,
    bonusIndex: account.bonusIndex,
  };

  const [vaultAddress] = await findVaultPda({ pact: pactAddress });
  const [reserveAddress] = await findReservePda({ pact: pactAddress });
  const [vaultBalance, reserveBalance] = await Promise.all([
    tokenBalance(rpc, vaultAddress),
    tokenBalance(rpc, reserveAddress),
  ]);

  const memberAccounts = await scan(rpc, pactAddress, MEMBER_DISCRIMINATOR, decodeMember);
  const waiverAccounts = await scan(rpc, pactAddress, WAIVER_REQUEST_DISCRIMINATOR, decodeWaiverRequest);

  const completionPool = pact.completionMet ? pact.completionPool : reserveBalance;
  const members = memberAccounts.map((member) => {
    const interest = (member.principal * pact.yieldIndex) / SCALE;
    const bonus = (member.principal * pact.bonusIndex) / SCALE;
    const completionShare = pact.totalWeight > 0n ? (completionPool * member.principal) / pact.totalWeight : 0n;
    return {
      address: member.address,
      owner: member.owner,
      principal: member.principal,
      status: member.status,
      joinedAt: Number(member.joinedAt),
      interest,
      bonus,
      completionShare,
      totalAtMaturity: member.principal + interest + bonus + completionShare,
    };
  });

  const myMember = viewer ? (members.find((member) => member.owner === viewer) ?? null) : null;
  const now = Math.floor(Date.now() / 1000);

  const waivers = await Promise.all(
    waiverAccounts.map(async (waiver) => {
      const requester = members.find((member) => member.address === waiver.member);
      const requesterPayout = requester ? requester.principal + requester.interest + requester.bonus : 0n;
      // A waiver costs the stayers the 70% of *accrued interest* that a forfeit
      // would have shared out (principal is never part of it). The viewer's
      // slice is weighted by their own principal.
      const remainingWeight = pact.totalWeight - (requester?.principal ?? 0n);
      const forfeitable = (requester?.interest ?? 0n) + (requester?.bonus ?? 0n);
      const stayerCut = (forfeitable * 7_000n) / 10_000n;
      const costToViewer =
        myMember && remainingWeight > 0n && myMember.address !== waiver.member
          ? (stayerCut * myMember.principal) / remainingWeight
          : 0n;

      let votedByViewer = false;
      if (myMember) {
        const [voteAddress] = await findVotePda({ waiver: waiver.address, voterMember: myMember.address });
        const vote = await fetchMaybeWaiverVote(rpc, voteAddress);
        votedByViewer = vote.exists;
      }

      return {
        address: waiver.address,
        member: waiver.member,
        owner: waiver.owner,
        reason: waiver.reason,
        createdAt: Number(waiver.createdAt),
        expiresAt: Number(waiver.expiresAt),
        eligibleWeight: waiver.eligibleWeight,
        yesWeight: waiver.yesWeight,
        executed: waiver.executed,
        expired: Number(waiver.expiresAt) <= now,
        requesterPayout,
        requesterPrincipal: requester?.principal ?? 0n,
        requesterInterest: requester?.interest ?? 0n,
        costToViewer,
        progressPercent:
          waiver.eligibleWeight > 0n ? Math.round(Number((waiver.yesWeight * 100n) / waiver.eligibleWeight)) : 0,
        quorumPercent: Math.round(pact.quorumBps / 100),
        votedByViewer,
      } satisfies WaiverView;
    }),
  );

  return {
    pact,
    vault: vaultBalance,
    reserve: reserveBalance,
    members,
    waivers,
    viewer,
    myMember,
  };
}

/** Reads a member's token balance for the connected wallet (their wallet USDC). */
export async function walletTokenBalance(rpc: Rpc, owner: Address, mint: Address): Promise<bigint> {
  const { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } = await import("@solana-program/token");
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return tokenBalance(rpc, ata);
}

export async function memberPdaFor(pact: Address, owner: Address): Promise<Address> {
  const [member] = await findMemberPda({ pact, memberOwner: owner });
  return member;
}

async function tokenBalance(rpc: Rpc, tokenAccount: Address): Promise<bigint> {
  const account = await fetchMaybeToken(rpc, tokenAccount);
  return account.exists ? account.data.amount : 0n;
}

/**
 * Program-wide account scan filtered by pact. Each Member / WaiverRequest stores
 * its pact at offset 8, so two memcmp filters keep this to one small page.
 *
 * Kit brands memcmp bytes as base58 strings; the casts below are the only place
 * that touches that nominal type.
 */
async function scan<T>(
  rpc: Rpc,
  pact: Address,
  discriminator: ReadonlyUint8Array,
  decode: (account: EncodedAccount) => { data: T },
): Promise<Array<T & { address: Address }>> {
  const base58 = getBase58Decoder();
  const response = await rpc
    .getProgramAccounts(PACT_PROGRAM_ADDRESS, {
      encoding: "base64",
      filters: [
        { memcmp: { offset: 0n, bytes: base58.decode(discriminator) as never, encoding: "base58" } },
        { memcmp: { offset: 8n, bytes: pact as never, encoding: "base58" } },
      ],
    })
    .send();

  return response.map((entry) => {
    const [encoded] = entry.account.data as [string, "base64"];
    const data = decodeBase64(encoded);
    const account: EncodedAccount = {
      address: entry.pubkey,
      data,
      executable: entry.account.executable,
      lamports: entry.account.lamports,
      programAddress: entry.account.owner,
      space: BigInt(data.length),
    };
    const decoded = decode(account).data;
    return { ...decoded, address: entry.pubkey };
  });
}

function decodeBase64(encoded: string): Uint8Array {
  return Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
}


/** Mint metadata for display (decimals + whether the account still exists). */
export async function loadMint(rpc: Rpc, mint: Address): Promise<{ decimals: number; exists: boolean }> {
  const account = await fetchMaybeMint(rpc, mint);
  return { decimals: account.exists ? account.data.decimals : 6, exists: account.exists };
}
