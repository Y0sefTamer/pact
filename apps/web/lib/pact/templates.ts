// Goal templates are frontend presets that resolve into CreatePactParams
// (AGENTS 4.7). The program only stores `template: u8`.
import { BPS } from "./config.ts";

export type TemplateId = 0 | 1 | 2 | 3;

export interface TemplatePreset {
  id: TemplateId;
  name: string;
  emoji: string;
  blurb: string;
  example: string;
  joinWindowSecs: number;
  termSecs: number;
  minDepositBase: bigint;
  minMembers: number;
  maxMembers: number;
  quorumBps: number;
  maxWaivers: number;
  waiverVoteSecs: bigint;
  completionBps: number;
  reserveSkimBps: number;
  /** Yield per weight per second, scaled by SCALE (see AGENTS 4.1). */
  yieldRate: bigint;
  /** Hidden behind ?demo=1 so the 90-second sprint never shows up by accident. */
  hidden?: boolean;
}

const DAY = 24 * 60 * 60;

/** 8% APR on the mock yield source: 0.08 * SCALE / seconds-per-year, floored. */
const APR_8_PCT = BigInt(Math.floor((0.08 * 1e12) / 31_536_000));

/** Demo Sprint only: 1% of principal over its 90-second term, so numbers show. */
const SPRINT_RATE = 111_111_111n;

export const TEMPLATES: TemplatePreset[] = [
  {
    id: 0,
    name: "Group Trip",
    emoji: "🏝️",
    blurb: "Everyone puts the same amount aside so the trip actually happens.",
    example: "Add $50 each. Keep every dollar you put in, even if plans change.",
    joinWindowSecs: 7 * DAY,
    termSecs: 30 * DAY,
    minDepositBase: 50_000_000n,
    minMembers: 2,
    maxMembers: 8,
    quorumBps: 6_000,
    maxWaivers: 1,
    waiverVoteSecs: BigInt(2 * DAY),
    completionBps: 8_000,
    reserveSkimBps: 1_000,
    yieldRate: APR_8_PCT,
  },
  {
    id: 1,
    name: "Shared Milestone",
    emoji: "🎓",
    blurb: "A long, steady save toward one date everybody cares about.",
    example: "Add $100 each. Interest builds the whole time you stay in.",
    joinWindowSecs: 7 * DAY,
    termSecs: 90 * DAY,
    minDepositBase: 100_000_000n,
    minMembers: 2,
    maxMembers: 10,
    quorumBps: 6_000,
    maxWaivers: 1,
    waiverVoteSecs: BigInt(2 * DAY),
    completionBps: 8_000,
    reserveSkimBps: 1_000,
    yieldRate: APR_8_PCT,
  },
  {
    id: 2,
    name: "30-Day Discipline",
    emoji: "🔥",
    blurb: "A short streak with friends. Show up, and keep the interest.",
    example: "Add $20 each. Leave early and you still get your $20 back.",
    joinWindowSecs: 3 * DAY,
    termSecs: 30 * DAY,
    minDepositBase: 20_000_000n,
    minMembers: 2,
    maxMembers: 6,
    quorumBps: 5_000,
    maxWaivers: 1,
    waiverVoteSecs: BigInt(DAY),
    completionBps: 8_000,
    reserveSkimBps: 1_000,
    yieldRate: APR_8_PCT,
  },
  {
    id: 3,
    name: "Demo Sprint",
    emoji: "⚡",
    blurb: "Hidden 90-second pact for demos: same money rules, no waiting.",
    example: "Add $10 each. Whole lifecycle in under two minutes.",
    joinWindowSecs: 20,
    termSecs: 90,
    minDepositBase: 10_000_000n,
    minMembers: 2,
    maxMembers: 4,
    quorumBps: 5_000,
    maxWaivers: 1,
    waiverVoteSecs: 60n,
    completionBps: 8_000,
    reserveSkimBps: 1_000,
    yieldRate: SPRINT_RATE,
    hidden: true,
  },
];

export const visibleTemplates = () => TEMPLATES.filter((template) => !template.hidden);

export const templateById = (id: number): TemplatePreset =>
  TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0];

export interface CreatePactArgs {
  pactId: bigint;
  template: number;
  startTs: bigint;
  termEnd: bigint;
  minDeposit: bigint;
  minMembers: number;
  maxMembers: number;
  yieldRate: bigint;
  reserveSkimBps: number;
  quorumBps: number;
  completionBps: number;
  waiverVoteSecs: bigint;
  maxWaivers: number;
}

/** Resolves a template into the exact `create_pact` arguments. */
export function createPactArgs(template: TemplatePreset, nowSecs = Math.floor(Date.now() / 1000)): CreatePactArgs {
  const startTs = BigInt(nowSecs + template.joinWindowSecs);
  return {
    // Unique per pact: seconds since epoch, kept well inside u64.
    pactId: BigInt(nowSecs),
    template: template.id,
    startTs,
    termEnd: startTs + BigInt(template.termSecs),
    minDeposit: template.minDepositBase,
    minMembers: template.minMembers,
    maxMembers: template.maxMembers,
    yieldRate: template.yieldRate,
    reserveSkimBps: template.reserveSkimBps,
    quorumBps: template.quorumBps,
    completionBps: template.completionBps,
    waiverVoteSecs: template.waiverVoteSecs,
    maxWaivers: template.maxWaivers,
  };
}

/** Share of the reserve that a completed group splits, as a plain percentage. */
export const completionPercent = (completionBps: number) => Math.round((completionBps / Number(BPS)) * 100);
