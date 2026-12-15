/**
 * What a device may send, checked once, on the server.
 *
 * The browser already validates its own store on read (`parseEvidence`), but a
 * route cannot assume the caller is that browser: an access token is a
 * credential, and a credential is a public API. So the same shape is checked
 * again here, against the atlas, and a request that fails is rejected whole
 * rather than half-applied — dropping the records a learner cannot see is how a
 * sync loses the half they needed.
 *
 * Kept out of `app/api/sync/route.ts` because Next validates a route module's
 * exports strictly; a helper exported for testing would fail the build.
 */

import type { EvidenceRecord } from "@/lib/atlas/evidence";
import { MILESTONES } from "@/lib/atlas/milestones";
import { parsePracticeAttempt } from "@/lib/drills/local-log";
import {
  attemptFingerprint,
  type AttemptPush,
  type CardPull,
  type CardPush,
  type EvidencePush,
} from "@/lib/sync/merge";

export const SYNC_EVIDENCE_SOURCES: ReadonlySet<EvidenceRecord["source"]> = new Set([
  "tone-drill",
  "tone-voices-drill",
  "listening-drill",
  "grammar-drill",
  "dictation-drill",
  "handwriting",
  "character-drill",
  "vocabulary-drill",
  "speaking-drill",
  "reading-drill",
  "review",
  "lesson",
  "tutor",
  "mock-exam",
  "self",
]);

/** The atlas is the definition of a capability; an unknown id is not one. */
const MILESTONE_IDS: ReadonlySet<string> = new Set(MILESTONES.map((milestone) => milestone.id));

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseEvidencePush(value: unknown): EvidencePush | null {
  if (!isObject(value)) return null;

  const { milestoneId, status, source, measurement, measuredAt } = value;
  if (typeof milestoneId !== "string" || !MILESTONE_IDS.has(milestoneId)) return null;
  if (status !== "passed" && status !== "failed") return null;
  if (typeof source !== "string" || !SYNC_EVIDENCE_SOURCES.has(source as EvidenceRecord["source"])) {
    return null;
  }
  if (typeof measurement !== "string" || measurement.trim().length === 0) return null;
  if (typeof measuredAt !== "string" || Number.isNaN(Date.parse(measuredAt))) return null;

  return {
    milestoneId,
    status,
    source: source as EvidenceRecord["source"],
    measurement: measurement.slice(0, 240),
    measuredAt: new Date(measuredAt).toISOString(),
  };
}

export function parseCardPush(value: unknown): CardPush | null {
  if (!isObject(value)) return null;

  const { wordId, itemKind, stability, difficulty, reps, lapses, lastReview, due, state } = value;

  if (typeof wordId !== "string" || wordId.trim().length === 0 || wordId.length > 128) return null;
  if (itemKind !== "word" && itemKind !== "character") return null;

  for (const number of [stability, difficulty, reps, lapses]) {
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0) return null;
  }
  if (typeof state !== "string" || state.length === 0 || state.length > 32) return null;
  if (typeof due !== "string" || Number.isNaN(Date.parse(due))) return null;
  if (lastReview !== null && typeof lastReview !== "string") return null;
  if (typeof lastReview === "string" && Number.isNaN(Date.parse(lastReview))) return null;

  return {
    wordId,
    itemKind,
    stability: stability as number,
    difficulty: difficulty as number,
    reps: Math.round(reps as number),
    lapses: Math.round(lapses as number),
    lastReview: (lastReview as string | null) ?? null,
    due: new Date(due).toISOString(),
    state,
  };
}

/**
 * A card the server sends back, with its word snapshot.
 *
 * Deliberately strict about the snapshot: the browser writes it into the review
 * deck, and a card with the wrong hanzi would teach the wrong word. A row whose
 * word has left the syllabus is dropped by the route before it gets here, so a
 * missing snapshot is corruption rather than an edge case.
 */
export function parseCardPull(value: unknown): CardPull | null {
  const push = parseCardPush(value);
  if (!push) return null;

  const { hanzi, pinyin, gloss, band, unitId } = value as Record<string, unknown>;
  if (typeof hanzi !== "string" || hanzi.length === 0 || hanzi.length > 16) return null;
  if (typeof pinyin !== "string" || pinyin.length > 128) return null;
  if (typeof gloss !== "string" || gloss.length === 0 || gloss.length > 240) return null;
  if (typeof band !== "number" || !Number.isInteger(band) || band < 1 || band > 7) return null;
  if (typeof unitId !== "string" || unitId.length === 0 || unitId.length > 32) return null;

  return { ...push, hanzi, pinyin, gloss, band, unitId };
}

/**
 * One practice row from a client.
 *
 * The drill-specific fields are validated by the browser's own parser, so a row
 * the log would drop on read cannot be stored on write. The fingerprint is then
 * recomputed and compared: identity is derived from content by one function, and
 * a client that sends its own id could otherwise collide with a different row.
 */
export function parseAttemptPush(value: unknown): AttemptPush | null {
  if (!isObject(value)) return null;

  const { fingerprint, at, kind, band, correct, payload } = value;
  if (typeof fingerprint !== "string" || fingerprint.length === 0 || fingerprint.length > 200) {
    return null;
  }
  if (typeof at !== "string" || Number.isNaN(Date.parse(at))) return null;
  if (typeof correct !== "boolean") return null;
  if (typeof band !== "number" || !Number.isInteger(band) || band < 1 || band > 7) return null;
  if (payload !== undefined && !isObject(payload)) return null;

  const candidate = { at, kind, band, correct, ...(payload ?? {}) };
  const attempt = parsePracticeAttempt(candidate);
  if (!attempt) return null;

  const derived = attemptFingerprint(attempt);
  if (derived !== fingerprint) return null;

  return {
    fingerprint: derived,
    at: new Date(attempt.at).toISOString(),
    kind: attempt.kind,
    band: attempt.band,
    correct: attempt.correct,
    payload: attemptToPayload(attempt),
  };
}

/** The fields that are not columns, as the row carries them. */
function attemptToPayload(attempt: ReturnType<typeof parsePracticeAttempt> & object): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(attempt)) {
    if (key === "at" || key === "kind" || key === "band" || key === "correct") continue;
    payload[key] = value;
  }
  return payload;
}
