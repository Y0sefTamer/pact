// Off-chain social data for Batch 7: pact metadata, member profiles, cheers,
// nudges and waiver notes. Nothing here ever touches the chain (AGENTS 4.7).
//
// Storage is a single JSON document on disk - a hackathon stand-in for Postgres.
// It lives outside git (`.data/`), and every write is atomic (tmp + rename).
// Server-only: route handlers import this, the client never does.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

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

export function dbPath(): string {
  return process.env.PACT_DB_PATH ?? path.join(process.cwd(), ".data", "pact.json");
}

function read(): Database {
  const file = dbPath();
  if (!existsSync(/*turbopackIgnore: true*/ file)) return structuredClone(DEFAULTS);
  try {
    const parsed = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Partial<Database>;
    return { ...structuredClone(DEFAULTS), ...parsed };
  } catch {
    return structuredClone(DEFAULTS);
  }
}

function write(database: Database) {
  const file = dbPath();
  mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(/*turbopackIgnore: true*/ tmp, `${JSON.stringify(database, null, 2)}\n`);
  renameSync(/*turbopackIgnore: true*/ tmp, file);
}

const now = () => Math.floor(Date.now() / 1000);
export const MAX_TEXT = 120;

export function getPactMeta(pact: string): PactMeta | null {
  return read().meta.find((entry) => entry.pact === pact) ?? null;
}

export function upsertPactMeta(pact: string, patch: { title?: string; emoji?: string }): PactMeta {
  const database = read();
  const existing = database.meta.find((entry) => entry.pact === pact);
  const next: PactMeta = {
    pact,
    title: clean(patch.title) ?? existing?.title,
    emoji: clean(patch.emoji, 4) ?? existing?.emoji,
    updatedAt: now(),
  };
  database.meta = [...database.meta.filter((entry) => entry.pact !== pact), next];
  write(database);
  return next;
}

export function listProfiles(pact: string): MemberProfile[] {
  return read().profiles.filter((profile) => profile.pact === pact);
}

export function upsertProfile(pact: string, owner: string, name: string): MemberProfile {
  const safe = clean(name, 32);
  if (!safe) throw new Error("A display name is required.");
  const database = read();
  const next: MemberProfile = { pact, owner, name: safe, updatedAt: now() };
  database.profiles = [
    ...database.profiles.filter((profile) => !(profile.pact === pact && profile.owner === owner)),
    next,
  ];
  write(database);
  return next;
}

export function listCheers(pact: string): Cheer[] {
  return read()
    .cheers.filter((cheer) => cheer.pact === pact)
    .slice(-50);
}

export function addCheer(pact: string, from: string, text: string): Cheer {
  const safe = clean(text) ?? "";
  const database = read();
  const cheer: Cheer = { pact, from, text: safe, at: now() };
  database.cheers = [...database.cheers, cheer].slice(-2000);
  write(database);
  return cheer;
}

export function listWaiverNotes(pact: string, waiver: string): WaiverNote[] {
  return read().waiverNotes.filter((note) => note.pact === pact && note.waiver === waiver);
}

export function addWaiverNote(pact: string, waiver: string, owner: string, text: string): WaiverNote {
  const safe = clean(text, 240);
  if (!safe) throw new Error("Write a short note first.");
  const database = read();
  const note: WaiverNote = { pact, waiver, owner, text: safe, at: now() };
  database.waiverNotes = [...database.waiverNotes, note].slice(-2000);
  write(database);
  return note;
}

/**
 * Nudges go to unfunded members during the join window only, at most once per
 * recipient per day (AGENTS 4.8). The message is fixed: it never mentions money.
 */
export function canNudge(pact: string, to: string, windowOpen: boolean): { ok: boolean; reason?: string } {
  if (!windowOpen) return { ok: false, reason: "The join window is closed." };
  const database = read();
  const dayAgo = now() - 86_400;
  const recent = database.nudges.some((nudge) => nudge.pact === pact && nudge.to === to && nudge.at >= dayAgo);
  if (recent) return { ok: false, reason: "You already nudged them today." };
  return { ok: true };
}

export function recordNudge(pact: string, to: string) {
  const database = read();
  database.nudges = [...database.nudges, { pact, to, at: now() }].slice(-2000);
  write(database);
}

// ---------------------------------------------------------------------------
// Devnet SOL drip (lib/../app/api/drip). Same JSON store, separate table.

export function hasDripped(address: string): boolean {
  return read().drips.some((drip) => drip.address === address);
}

export function countDripsSince(since: number): number {
  return read().drips.filter((drip) => drip.at >= since).length;
}

export function countDripsForIpSince(ip: string, since: number): number {
  return read().drips.filter((drip) => drip.ip === ip && drip.at >= since).length;
}

/** Recorded only after a drip is sent, so a failed send never burns an address. */
export function recordDrip(address: string, ip: string) {
  const database = read();
  database.drips = [...database.drips, { address, ip, at: now() }];
  write(database);
}

function clean(value: string | undefined, max = MAX_TEXT): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.replace(/\s+/g, " ").trim().slice(0, max);
  return trimmed.length > 0 ? trimmed : undefined;
}
