// Off-chain social data for Batch 7: pact metadata, member profiles, cheers,
// nudges and waiver notes. Nothing here ever touches the chain (AGENTS 4.7).
//
// Two backends behind one API:
//
//   * Upstash Redis over REST, when UPSTASH_REDIS_REST_URL/TOKEN are set. That
//     is the hosted store, and the one a Vercel deploy must use - serverless
//     filesystems are read-only and per-invocation.
//   * the local JSON document at `.data/pact.json` otherwise (tmp + rename, so
//     a write is atomic), which is what `pnpm dev` and the devnet scripts use.
//
// Function names, arguments, return types and the stored shapes are unchanged;
// they are async now because a hosted store answers over the network. Routes
// `await` them, the UI is untouched (it only ever calls the HTTP routes).
//
// Server-only: route handlers import this, the client never does.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ApiError } from "@/lib/server/api.ts";
import { hasRedis, redis, redisPipeline, type RedisCommand } from "@/lib/server/upstash.ts";

export interface PactMeta {
  pact: string;
  title?: string;
  emoji?: string;
  updatedAt: number;
}

export interface MemberProfile {
  pact: string;
  owner: string;
  name: string;
  updatedAt: number;
}

export interface Cheer {
  pact: string;
  from: string;
  text: string;
  at: number;
}

export interface WaiverNote {
  pact: string;
  waiver: string;
  owner: string;
  text: string;
  at: number;
}

interface NudgeLog {
  pact: string;
  to: string;
  at: number;
}

/** One devnet SOL drip. Kept forever: an address may only be dripped once. */
interface DripLog {
  address: string;
  ip: string;
  at: number;
}

interface Database {
  meta: PactMeta[];
  profiles: MemberProfile[];
  cheers: Cheer[];
  waiverNotes: WaiverNote[];
  nudges: NudgeLog[];
  drips: DripLog[];
}

const DEFAULTS: Database = { meta: [], profiles: [], cheers: [], waiverNotes: [], nudges: [], drips: [] };

const CHEERS_KEPT = 2000;
const CHEERS_SHOWN = 50;
const NOTES_KEPT = 2000;
const NUDGE_WINDOW_SECS = 86_400;
const DRIP_LOG_KEPT_SECS = 7 * 86_400;

/**
 * Raised when the configured store cannot be used at all (a read-only
 * serverless filesystem with no Upstash credentials). Routes turn this into a
 * 503 with instructions instead of an empty 500.
 */
export class StoreUnavailableError extends ApiError {
  constructor(detail: string) {
    super(
      503,
      "The social store isn't configured on this server.",
      `${detail} Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for a hosted deploy.`,
    );
    this.name = "StoreUnavailableError";
  }
}

/** A user-facing validation message (422), not a storage failure. */
export class StoreValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreValidationError";
  }
}

export function dbPath(): string {
  return process.env.PACT_DB_PATH ?? path.join(process.cwd(), ".data", "pact.json");
}

const now = () => Math.floor(Date.now() / 1000);
export const MAX_TEXT = 120;

// ---------------------------------------------------------------------------
// Storage contract. Everything above this line is policy; everything below is
// one of two ways to keep the bytes.

interface Store {
  readMeta(pact: string): Promise<PactMeta | null>;
  writeMeta(meta: PactMeta): Promise<void>;
  readProfiles(pact: string): Promise<MemberProfile[]>;
  writeProfile(profile: MemberProfile): Promise<void>;
  readCheers(pact: string, limit: number): Promise<Cheer[]>;
  pushCheer(cheer: Cheer): Promise<void>;
  readNotes(pact: string, waiver: string): Promise<WaiverNote[]>;
  pushNote(note: WaiverNote): Promise<void>;
  readNudge(pact: string, to: string): Promise<number | null>;
  writeNudge(nudge: NudgeLog): Promise<void>;
  readDrip(address: string): Promise<number | null>;
  /** Drips recorded at or after `since`. */
  countDrips(since: number): Promise<number>;
  /** Drips recorded for this IP at or after `since`. */
  countDripsForIp(ip: string, since: number): Promise<number>;
  /** Atomically reserves "this address has not been dripped". */
  claimDrip(address: string, at: number): Promise<boolean>;
  releaseDrip(address: string): Promise<void>;
  writeDrip(drip: DripLog): Promise<void>;
}

// ---------------------------------------------------------------------------
// File backend: one JSON document, atomic replace on write.

/** Claims in flight in this process. Never persisted: a failed send must not burn an address. */
const pendingDrips = new Set<string>();

function readFile(): Database {
  const file = dbPath();
  if (!existsSync(/*turbopackIgnore: true*/ file)) return structuredClone(DEFAULTS);
  try {
    const parsed = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Partial<Database>;
    return { ...structuredClone(DEFAULTS), ...parsed };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

function writeFile(database: Database) {
  const file = dbPath();
  try {
    mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(/*turbopackIgnore: true*/ tmp, `${JSON.stringify(database, null, 2)}\n`);
    renameSync(/*turbopackIgnore: true*/ tmp, file);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM" || code === "ENOENT") {
      throw new StoreUnavailableError(`Writing ${file} failed (${code}).`);
    }
    throw error;
  }
}

function mutate(change: (database: Database) => Database): Database {
  const database = change(readFile());
  writeFile(database);
  return database;
}

const fileStore: Store = {
  async readMeta(pact) {
    return readFile().meta.find((entry) => entry.pact === pact) ?? null;
  },
  async writeMeta(meta) {
    mutate((database) => ({
      ...database,
      meta: [...database.meta.filter((entry) => entry.pact !== meta.pact), meta],
    }));
  },
  async readProfiles(pact) {
    return readFile().profiles.filter((profile) => profile.pact === pact);
  },
  async writeProfile(profile) {
    mutate((database) => ({
      ...database,
      profiles: [
        ...database.profiles.filter(
          (entry) => !(entry.pact === profile.pact && entry.owner === profile.owner),
        ),
        profile,
      ],
    }));
  },
  async readCheers(pact, limit) {
    return readFile()
      .cheers.filter((cheer) => cheer.pact === pact)
      .slice(-limit);
  },
  async pushCheer(cheer) {
    mutate((database) => ({ ...database, cheers: [...database.cheers, cheer].slice(-CHEERS_KEPT) }));
  },
  async readNotes(pact, waiver) {
    return readFile().waiverNotes.filter((note) => note.pact === pact && note.waiver === waiver);
  },
  async pushNote(note) {
    mutate((database) => ({ ...database, waiverNotes: [...database.waiverNotes, note].slice(-NOTES_KEPT) }));
  },
  async readNudge(pact, to) {
    const at = readFile()
      .nudges.filter((nudge) => nudge.pact === pact && nudge.to === to)
      .map((nudge) => nudge.at);
    return at.length ? Math.max(...at) : null;
  },
  async writeNudge(nudge) {
    mutate((database) => ({ ...database, nudges: [...database.nudges, nudge].slice(-CHEERS_KEPT) }));
  },
  async readDrip(address) {
    const entry = readFile().drips.find((drip) => drip.address === address);
    return entry ? entry.at : null;
  },
  async countDrips(since) {
    return readFile().drips.filter((drip) => drip.at >= since).length;
  },
  async countDripsForIp(ip, since) {
    return readFile().drips.filter((drip) => drip.ip === ip && drip.at >= since).length;
  },
  async claimDrip(address, at) {
    if (pendingDrips.has(address)) return false;
    if (readFile().drips.some((drip) => drip.address === address)) return false;
    pendingDrips.add(address);
    // Keep the in-process reservation from outliving a crashed request.
    setTimeout(() => pendingDrips.delete(address), 10 * 60_000).unref?.();
    void at;
    return true;
  },
  async releaseDrip(address) {
    pendingDrips.delete(address);
  },
  async writeDrip(drip) {
    pendingDrips.delete(drip.address);
    mutate((database) => ({ ...database, drips: [...database.drips, drip] }));
  },
};

// ---------------------------------------------------------------------------
// Upstash backend. Keys are prefixed per table; values are the same JSON the
// file backend stores, so a migration is a copy and the shapes never diverge.

const K = {
  meta: (pact: string) => `pact:meta:${pact}`,
  profiles: (pact: string) => `pact:profiles:${pact}`,
  cheers: (pact: string) => `pact:cheers:${pact}`,
  notes: (pact: string, waiver: string) => `pact:notes:${pact}:${waiver}`,
  nudge: (pact: string, to: string) => `pact:nudge:${pact}:${to}`,
  drip: (address: string) => `drip:addr:${address}`,
  dripLog: "drip:log",
  dripIp: (ip: string) => `drip:ip:${ip}`,
};

const asNumber = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const asJson = <T>(value: unknown): T | null => {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
};

const flatten = <T>(values: unknown[]): T[] => values.map(asJson<T>).filter((value): value is T => value !== null);

const redisStore: Store = {
  async readMeta(pact) {
    return asJson<PactMeta>(await redis(["GET", K.meta(pact)]));
  },
  async writeMeta(meta) {
    await redis(["SET", K.meta(meta.pact), JSON.stringify(meta)]);
  },
  async readProfiles(pact) {
    const pairs = await redis<unknown[]>(["HGETALL", K.profiles(pact)]);
    // HGETALL replies flat: field, value, field, value...
    return flatten<MemberProfile>(pairs.filter((_, index) => index % 2 === 1));
  },
  async writeProfile(profile) {
    await redis(["HSET", K.profiles(profile.pact), profile.owner, JSON.stringify(profile)]);
  },
  async readCheers(pact, limit) {
    // LPUSH keeps newest first; the file store returns oldest-first, so reverse.
    const entries = await redis<unknown[]>(["LRANGE", K.cheers(pact), 0, limit - 1]);
    return flatten<Cheer>(entries).reverse();
  },
  async pushCheer(cheer) {
    await redisPipeline([
      ["LPUSH", K.cheers(cheer.pact), JSON.stringify(cheer)],
      ["LTRIM", K.cheers(cheer.pact), 0, CHEERS_KEPT - 1],
    ]);
  },
  async readNotes(pact, waiver) {
    const entries = await redis<unknown[]>(["LRANGE", K.notes(pact, waiver), 0, -1]);
    return flatten<WaiverNote>(entries).reverse();
  },
  async pushNote(note) {
    await redisPipeline([
      ["LPUSH", K.notes(note.pact, note.waiver), JSON.stringify(note)],
      ["LTRIM", K.notes(note.pact, note.waiver), 0, NOTES_KEPT - 1],
    ]);
  },
  async readNudge(pact, to) {
    return asNumber(await redis(["GET", K.nudge(pact, to)]));
  },
  async writeNudge(nudge) {
    // The TTL *is* the "once per recipient per day" rule.
    await redis(["SET", K.nudge(nudge.pact, nudge.to), nudge.at, "EX", NUDGE_WINDOW_SECS]);
  },
  async readDrip(address) {
    return asNumber(await redis(["GET", K.drip(address)]));
  },
  async countDrips(since) {
    return asNumber(await redis(["ZCOUNT", K.dripLog, since, "+inf"])) ?? 0;
  },
  async countDripsForIp(ip, since) {
    return asNumber(await redis(["ZCOUNT", K.dripIp(ip), since, "+inf"])) ?? 0;
  },
  async claimDrip(address, at) {
    // SET NX is the atomic bit: exactly one caller can win an address, no
    // matter how many lambdas race each other.
    const reply = await redis(["SET", K.drip(address), at, "NX"]);
    return reply === "OK";
  },
  async releaseDrip(address) {
    await redis(["DEL", K.drip(address)]);
  },
  async writeDrip(drip) {
    const commands: RedisCommand[] = [
      ["ZADD", K.dripLog, drip.at, drip.address],
      ["ZADD", K.dripIp(drip.ip), drip.at, `${drip.address}:${drip.at}`],
      ["ZREMRANGEBYSCORE", K.dripLog, "-inf", drip.at - DRIP_LOG_KEPT_SECS],
      ["ZREMRANGEBYSCORE", K.dripIp(drip.ip), "-inf", drip.at - DRIP_LOG_KEPT_SECS],
    ];
    await redisPipeline(commands);
  },
};

const store = (): Store => (hasRedis() ? redisStore : fileStore);

// ---------------------------------------------------------------------------
// Public API. Same names and arguments as the file-only version.

export async function getPactMeta(pact: string): Promise<PactMeta | null> {
  return store().readMeta(pact);
}

export async function upsertPactMeta(pact: string, patch: { title?: string; emoji?: string }): Promise<PactMeta> {
  const existing = await store().readMeta(pact);
  const next: PactMeta = {
    pact,
    title: clean(patch.title) ?? existing?.title,
    emoji: clean(patch.emoji, 4) ?? existing?.emoji,
    updatedAt: now(),
  };
  await store().writeMeta(next);
  return next;
}

export async function listProfiles(pact: string): Promise<MemberProfile[]> {
  return store().readProfiles(pact);
}

export async function upsertProfile(pact: string, owner: string, name: string): Promise<MemberProfile> {
  const safe = clean(name, 32);
  if (!safe) throw new StoreValidationError("A display name is required.");
  const next: MemberProfile = { pact, owner, name: safe, updatedAt: now() };
  await store().writeProfile(next);
  return next;
}

export async function listCheers(pact: string): Promise<Cheer[]> {
  return store().readCheers(pact, CHEERS_SHOWN);
}

export async function addCheer(pact: string, from: string, text: string): Promise<Cheer> {
  const cheer: Cheer = { pact, from, text: clean(text) ?? "", at: now() };
  await store().pushCheer(cheer);
  return cheer;
}

export async function listWaiverNotes(pact: string, waiver: string): Promise<WaiverNote[]> {
  return store().readNotes(pact, waiver);
}

export async function addWaiverNote(pact: string, waiver: string, owner: string, text: string): Promise<WaiverNote> {
  const safe = clean(text, 240);
  if (!safe) throw new StoreValidationError("Write a short note first.");
  const note: WaiverNote = { pact, waiver, owner, text: safe, at: now() };
  await store().pushNote(note);
  return note;
}

/**
 * Nudges go to unfunded members during the join window only, at most once per
 * recipient per day (AGENTS 4.8). The message is fixed: it never mentions money.
 */
export async function canNudge(
  pact: string,
  to: string,
  windowOpen: boolean,
): Promise<{ ok: boolean; reason?: string }> {
  if (!windowOpen) return { ok: false, reason: "The join window is closed." };
  const at = await store().readNudge(pact, to);
  if (at !== null && at >= now() - NUDGE_WINDOW_SECS) {
    return { ok: false, reason: "You already nudged them today." };
  }
  return { ok: true };
}

export async function recordNudge(pact: string, to: string): Promise<void> {
  await store().writeNudge({ pact, to, at: now() });
}

// ---------------------------------------------------------------------------
// Devnet SOL drip (app/api/drip). Same store, its own table.
//
// The path to one-drip-per-address is: `claimDripAddress` (atomic), then the
// transfer, then `recordDrip`; a failed transfer calls `releaseDripAddress` so
// the address is not burned by an error.

export async function hasDripped(address: string): Promise<boolean> {
  return (await store().readDrip(address)) !== null;
}

export async function countDripsSince(since: number): Promise<number> {
  return store().countDrips(since);
}

export async function countDripsForIpSince(ip: string, since: number): Promise<number> {
  return store().countDripsForIp(ip, since);
}

/** Atomically reserves the address. False means it was already dripped (or in flight). */
export async function claimDripAddress(address: string): Promise<boolean> {
  return store().claimDrip(address, now());
}

/** Frees a reservation whose transfer never landed. */
export async function releaseDripAddress(address: string): Promise<void> {
  await store().releaseDrip(address);
}

/** Recorded only after a drip is sent, so a failed send never burns an address. */
export async function recordDrip(address: string, ip: string): Promise<void> {
  await store().writeDrip({ address, ip, at: now() });
}

function clean(value: string | undefined, max = MAX_TEXT): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.replace(/\s+/g, " ").trim().slice(0, max);
  return trimmed.length > 0 ? trimmed : undefined;
}
