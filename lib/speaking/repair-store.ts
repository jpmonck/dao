/**
 * Reading the saved speaking repair as today's warm-up.
 *
 * `lib/speaking/repair.ts` already reads and writes `dao.speaking.repair.v1`;
 * this module is a read-only layer over it that answers the two questions the
 * daily session needs and the loop itself never asks:
 *
 *   1. Is the repair still current? A failure only changes the next plan while
 *      it is recent; an old one is history.
 *   2. Was it a spoken attempt or a typed rehearsal? Typed answers are checked
 *      for content but are never written to the speaking log, so they are not
 *      evidence of a measured failure. A warm-up built from one must say
 *      "practice", not "the recogniser missed this".
 *
 * Nothing here is sent anywhere and nothing here is evidence. It reads the
 * browser's own keys and returns null when they are absent, unreadable, stale,
 * or when there is no browser at all (SSR and the test runner).
 */

import { readPracticeLog, type PracticeAttempt } from "@/lib/drills/local-log";
import { SPEAKING_CONVERSATION_POINT } from "./constants";
import { normaliseExchangeId } from "./exchange-id";
import { SPEAKING_REPAIR_KEY, readSpeakingRepair } from "./repair";
import type { SpeakingRepair } from "./score";

/**
 * How long a repair stays warm.
 *
 * Three days, not one: skipping a day or two — a weekend, a bad week — should
 * not silently delete the line the learner still owes. It is also not
 * indefinite: a failure from a fortnight ago is history, and a plan that keeps
 * resurrecting it would be making a claim about today that the evidence no
 * longer supports.
 */
export const SPEAKING_REPAIR_WINDOW_DAYS = 3;
export const SPEAKING_REPAIR_WINDOW_MS = SPEAKING_REPAIR_WINDOW_DAYS * 24 * 60 * 60 * 1000;

/** A timestamp a few minutes ahead of the clock is skew, not a stale repair. */
const FUTURE_SKEW_MS = 5 * 60 * 1000;

/**
 * How far before the scorecard a spoken row may sit and still belong to the
 * same loop. Four exchanges take a couple of minutes; fifteen is generous and
 * still much shorter than the gap between two loops.
 */
const LOOP_WINDOW_MS = 15 * 60 * 1000;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * What the browser can honestly say about how the repair was produced.
 *
 * `spoken` is a measured failure: either the payload records that the line was
 * spoken, or a matching spoken attempt sits in the practice log. `typed` is a
 * rehearsal the payload itself marked as typed. `unrecorded` is now only for a
 * repair saved by an older build that did not record the flag and that has no
 * matching spoken row; it still says practice without claiming either a
 * measured failure or that the learner typed it.
 */
export type RepairOrigin = "spoken" | "typed" | "unrecorded";

export interface SpeakingRepairWarmup {
  repair: SpeakingRepair;
  origin: RepairOrigin;
  /** Band parsed from the unit id, or null when the id is not one we recognise. */
  band: number | null;
  /** Whole days since the repair, floored. Useful for copy and tests. */
  ageDays: number;
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The raw payload, kept separate because the reader strips unknown markers. */
function rawRepair(store: Storage | null): string | null {
  if (!store) return null;
  try {
    return store.getItem(SPEAKING_REPAIR_KEY);
  } catch {
    return null;
  }
}

/** `hsk1-u001` → 1. Anything else is null rather than a guessed band. */
export function bandOfUnit(unitId: string): number | null {
  const match = /^hsk([1-7])-u\d{3}$/.exec(unitId);
  if (!match) return null;
  const band = Number(match[1]);
  return band >= 1 && band <= 7 ? band : null;
}

/**
 * Is this repair still close enough to yesterday to open today?
 *
 * A timestamp far in the future is rejected: a clock that is a day out should
 * not pin a warm-up to the top of the plan indefinitely.
 */
export function speakingRepairIsRecent(
  repair: Pick<SpeakingRepair, "at">,
  now: Date = new Date(),
): boolean {
  const at = Date.parse(repair.at);
  if (!Number.isFinite(at)) return false;
  const age = now.getTime() - at;
  if (age < -FUTURE_SKEW_MS) return false;
  return age <= SPEAKING_REPAIR_WINDOW_MS;
}

/**
 * The writer records how the repair was produced (`typed: true|false`), so this
 * is the primary signal. A payload saved by an older build has no flag, and
 * then the practice log decides.
 */
function explicitOrigin(raw: string | null): RepairOrigin | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.typed === true || record.rehearsal === true || record.origin === "rehearsal") {
    return "typed";
  }
  if (
    record.typed === false ||
    record.rehearsal === false ||
    record.spoken === true ||
    record.origin === "spoken"
  ) {
    return "spoken";
  }
  return null;
}

/**
 * Is there a spoken attempt for this exact exchange in the practice log?
 *
 * The loop writes one row per spoken, non-empty first answer and none for a
 * typed one. For a repair saved before the writer recorded the flag, a matching
 * row near the scorecard is the positive proof that the line was spoken. A row
 * for another exchange does not count: the repair must not claim a failure the
 * learner did not have.
 */
export function spokenInLog(
  repair: Pick<SpeakingRepair, "at" | "exchangeId">,
  log: ReadonlyArray<PracticeAttempt>,
): boolean {
  const at = Date.parse(repair.at);
  if (!Number.isFinite(at)) return false;

  return log.some((attempt) => {
    if (attempt.kind !== "speaking") return false;
    if (attempt.point !== SPEAKING_CONVERSATION_POINT) return false;
    if (!attempt.exerciseId) return false;
    // Compare the normalised spelling: a repair still holding a legacy `#` id
    // must match a row written with `.`. See `exchange-id.ts`; this tolerance is
    // removable once no `#` id can still be in storage.
    if (normaliseExchangeId(attempt.exerciseId) !== normaliseExchangeId(repair.exchangeId)) {
      return false;
    }
    const logged = Date.parse(attempt.at);
    if (!Number.isFinite(logged)) return false;
    const age = at - logged;
    return age >= 0 && age <= LOOP_WINDOW_MS;
  });
}

function originOf(
  repair: SpeakingRepair,
  raw: string | null,
  log: ReadonlyArray<PracticeAttempt>,
): RepairOrigin {
  return explicitOrigin(raw) ?? (spokenInLog(repair, log) ? "spoken" : "unrecorded");
}

export interface ReadSpeakingRepairOptions {
  now?: Date;
  storage?: Storage;
  /** The practice log, when the caller already read it. Read from storage otherwise. */
  log?: ReadonlyArray<PracticeAttempt>;
}

/**
 * The repair as a warm-up, or null when there is nothing safe to warm up with.
 *
 * SSR-safe and tolerant: a missing key, corrupt JSON, an older payload without
 * tones, or a stale timestamp all mean "no warm-up", never a throw.
 */
export function readSpeakingRepairWarmup(
  options: ReadSpeakingRepairOptions = {},
): SpeakingRepairWarmup | null {
  const store = storageOf(options.storage);
  const repair = readSpeakingRepair(store ?? undefined);
  if (!repair) return null;

  const now = options.now ?? new Date();
  if (!speakingRepairIsRecent(repair, now)) return null;

  const raw = rawRepair(store);
  const log = options.log ?? readPracticeLog(store ?? undefined);

  return {
    repair,
    origin: originOf(repair, raw, log),
    band: bandOfUnit(repair.unitId),
    ageDays: Math.max(0, Math.floor((now.getTime() - Date.parse(repair.at)) / MS_PER_DAY)),
  };
}
