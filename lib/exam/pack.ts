/**
 * A past-sitting record the owner can pool, without a backend.
 *
 * The exam exit gate is calibration on 100 completed mocks. With progress kept
 * in the browser, that number has to arrive on **one device** to count, and one
 * learner needs roughly 33 hours of exam sitting to produce it. So the gate is
 * reachable only by pooling several learners' records, and this module is the
 * only honest way to do that without turning study into telemetry.
 *
 * What a pack contains: for each completed mock, the probability the panel
 * showed *before* it and whether it was passed. Nothing else. No account id, no
 * email, no attempt id, no free text, and the timestamp is cut to a date — the
 * point is the numbers, not who sat them.
 *
 * Why no identifiers is not just a privacy stance but a correctness one:
 * `onlinePredictions` computes each probability from that learner's *earlier*
 * attempts only, so every entry is already out-of-sample. Pooling them is
 * therefore valid, whereas pooling final scores across learners would not be.
 *
 * The build is carried and checked. A change to a paper, a grade threshold or
 * the prior makes predictions incomparable, so two packs from different builds
 * are refused by default rather than quietly averaged into one distribution.
 */

import type { ExamAttempt } from "./attempts";
import { onlinePredictions } from "./readiness";

export const PACK_FORMAT = "dao.exam-calibration";
export const PACK_VERSION = 1;

/** One completed mock, reduced to what calibration needs. */
export interface PackEntry {
  band: number;
  /** Date only, `YYYY-MM-DD`. Not a timestamp: the time of day is not needed. */
  date: string;
  /** The probability shown before this attempt, from earlier attempts only. */
  probability: number;
  outcome: 0 | 1;
}

export interface CalibrationPack {
  format: typeof PACK_FORMAT;
  version: number;
  /** The build that produced these predictions; pooling refuses mixed values. */
  build: string;
  /** Date the pack was written, not the date of the last attempt. */
  generated: string;
  entries: PackEntry[];
}

const BANDS = [1, 2, 3, 4, 5, 6, 7];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isBand(value: unknown): value is number {
  return typeof value === "number" && BANDS.includes(value);
}

/**
 * Build a pack from this browser's completed mocks.
 *
 * Only bands with at least one attempt appear, so an empty pack is empty rather
 * than padded with zeroes that would look like data.
 */
export function buildPack(
  attempts: ReadonlyArray<ExamAttempt>,
  options: { build: string; now?: Date },
): CalibrationPack {
  const entries: PackEntry[] = [];
  for (const band of BANDS) {
    for (const prediction of onlinePredictions(attempts, band)) {
      const date = prediction.at.slice(0, 10);
      // An unparseable timestamp is skipped rather than dated today: a wrong
      // date would misorder a learner's own sequence when pooled.
      if (!DATE.test(date)) continue;
      entries.push({
        band,
        date,
        probability: prediction.probability,
        outcome: prediction.outcome,
      });
    }
  }
  const now = options.now ?? new Date();
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    build: options.build,
    generated: now.toISOString().slice(0, 10),
    entries,
  };
}

export interface ParsedPack {
  pack: CalibrationPack;
  /** Entries dropped because they did not validate, with a count, not a list. */
  rejected: number;
}

/**
 * Parse a pack from JSON.
 *
 * Strict about the envelope, forgiving about individual entries: one corrupt
 * row must not cost the owner a whole volunteer's data, but the count of
 * dropped rows is returned rather than hidden, because a pack that is mostly
 * rejected is not evidence.
 */
export function parsePack(raw: string): ParsedPack | { error: string } {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { error: "not JSON" };
  }
  if (typeof value !== "object" || value === null) return { error: "not an object" };
  const record = value as Record<string, unknown>;

  if (record.format !== PACK_FORMAT) {
    return { error: `not a Dao calibration pack (format: ${String(record.format)})` };
  }
  if (record.version !== PACK_VERSION) {
    return { error: `unsupported pack version ${String(record.version)}, this build reads ${PACK_VERSION}` };
  }
  if (typeof record.build !== "string" || record.build.length === 0) {
    return { error: "pack has no build; mixed builds cannot be pooled" };
  }
  if (typeof record.generated !== "string" || !DATE.test(record.generated)) {
    return { error: "pack has no valid generated date" };
  }
  if (!Array.isArray(record.entries)) return { error: "pack has no entries array" };

  const entries: PackEntry[] = [];
  let rejected = 0;
  for (const entry of record.entries) {
    if (typeof entry !== "object" || entry === null) {
      rejected += 1;
      continue;
    }
    const row = entry as Record<string, unknown>;
    const probability = row.probability;
    const outcome = row.outcome;
    const valid =
      isBand(row.band) &&
      typeof row.date === "string" &&
      DATE.test(row.date) &&
      typeof probability === "number" &&
      Number.isFinite(probability) &&
      probability >= 0 &&
      probability <= 1 &&
      (outcome === 0 || outcome === 1);
    if (!valid) {
      rejected += 1;
      continue;
    }
    entries.push({
      band: row.band as number,
      date: row.date as string,
      probability,
      outcome: outcome as 0 | 1,
    });
  }

  return {
    pack: {
      format: PACK_FORMAT,
      version: PACK_VERSION,
      build: record.build,
      generated: record.generated,
      entries,
    },
    rejected,
  };
}

export interface PooledPacks {
  entries: PackEntry[];
  /** Distinct builds seen, ascending. One entry means the pool is comparable. */
  builds: string[];
  /** Packs excluded because their build differed from the first one read. */
  excluded: Array<{ build: string; entries: number }>;
  rejected: number;
}

/**
 * Pool several packs.
 *
 * The first pack's build wins and any pack from another build is held back and
 * reported. This is deliberately not "use the majority build": silently picking
 * a winner would make the number depend on argument order.
 */
export function poolPacks(
  packs: ReadonlyArray<CalibrationPack>,
  options: { allowMixedBuilds?: boolean; rejected?: number } = {},
): PooledPacks {
  const builds = [...new Set(packs.map((pack) => pack.build))].sort();
  const entries: PackEntry[] = [];
  const excluded: Array<{ build: string; entries: number }> = [];

  if (options.allowMixedBuilds) {
    for (const pack of packs) entries.push(...pack.entries);
    return { entries, builds, excluded, rejected: options.rejected ?? 0 };
  }

  const anchor = packs[0]?.build;
  for (const pack of packs) {
    if (pack.build !== anchor) {
      excluded.push({ build: pack.build, entries: pack.entries.length });
      continue;
    }
    entries.push(...pack.entries);
  }
  return { entries, builds, excluded, rejected: options.rejected ?? 0 };
}

/** Entries per band, so a pool is described before it is trusted. */
export function perBand(entries: ReadonlyArray<PackEntry>): Array<{ band: number; count: number }> {
  return BANDS.map((band) => ({
    band,
    count: entries.filter((entry) => entry.band === band).length,
  })).filter((row) => row.count > 0);
}
