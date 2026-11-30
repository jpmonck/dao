/**
 * Every spoken answer the app already checks, kept as a first-class attempt.
 *
 * Before this file, a speaking result lived only inside the component that
 * produced it: the transcript disappeared on reload, so a teacher could not be
 * handed "the attempt where I said 四是四". This is the local record the review
 * sheet is built from.
 *
 * It is additive to `lib/speaking/**`: exchange id semantics (`<unitId>.<turnIndex>`)
 * and every existing shape are untouched. Storage follows the `dao.*` idiom in
 * `lib/hsk/local-progress.ts` — versioned key, tolerant parse, never throws.
 *
 * Privacy: the browser recogniser returns a transcript, not audio. We store only
 * that transcript. The export says so, because a teacher sheet that implied
 * "your voice is in here" would be lying.
 */

import { isStorableId } from "@/lib/drills/local-log";
import type { SpeakingVerdict } from "@/lib/drills/speaking";
import { mintSpeakingAttemptId } from "./ids";
import type { LoopVerdict } from "./types";

export const SPEAKING_ATTEMPTS_KEY = "dao.speaking.attempts.v1";
export const MAX_SPEAKING_ATTEMPTS = 200;
export const SPEAKING_ATTEMPT_SCHEMA = 1;

export type SpeakingAttemptVerdict = SpeakingVerdict | LoopVerdict;
export type SpeakingAttemptSource = "loop" | "drill";

export interface AttemptCharacter {
  char: string;
  typed?: string;
  tone: number | null;
}

export interface SpeakingAttemptRecord {
  schema: 1;
  /** Storable id minted once; the teacher review points at this, not at a time. */
  id: string;
  at: string;
  band: number;
  unitId: string;
  /** `<unitId>.<turnIndex>` for the loop, or the drill prompt id for a drill. */
  exchangeId: string;
  source: SpeakingAttemptSource;
  sceneTitle: string | null;
  promptHanzi: string;
  promptPinyin: string;
  promptEn: string;
  promptAudio: string | null;
  targetHanzi: string;
  targetPinyin: string;
  targetEn: string;
  /** Committed clip resolved from the audio manifest, when one exists. */
  targetAudio: string | null;
  /** What the browser recogniser resolved, or what the learner typed. */
  transcript: string;
  verdict: SpeakingAttemptVerdict;
  /** True when this was a typed rehearsal, never counted as speaking evidence. */
  typed: boolean;
  failedCharacters: AttemptCharacter[];
  failedTones: number[];
}

export type SpeakingAttemptDraft = Omit<SpeakingAttemptRecord, "schema" | "id" | "at"> & {
  at?: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const VERDICTS: readonly SpeakingAttemptVerdict[] = [
  "understood",
  "close",
  "unclear",
  "silent",
  "partial",
  "empty",
];

const AUDIO_PATH = /^\/audio\/[a-z0-9/_.-]+\.mp3$/i;
const MAX_TRANSCRIPT = 300;

function storageOf(storage?: StorageLike | null): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function optionalText(value: unknown, limit: number): string | null {
  const trimmed = text(value, limit);
  return trimmed.length > 0 ? trimmed : null;
}

function audioPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return AUDIO_PATH.test(trimmed) && !trimmed.includes("..") ? trimmed : null;
}

function iso(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  return value;
}

function tone(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 4
    ? value
    : null;
}

function characters(value: unknown): AttemptCharacter[] {
  if (!Array.isArray(value)) return [];
  const out: AttemptCharacter[] = [];
  for (const raw of value.slice(0, 20)) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const char = text(record.char, 8);
    if (!char) continue;
    out.push({
      char,
      typed: optionalText(record.typed, 8) ?? undefined,
      tone: tone(record.tone),
    });
  }
  return out;
}

function failedTones(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      value
        .map(tone)
        .filter((item): item is number => item !== null)
        .slice(0, 4),
    ),
  ].sort((left, right) => left - right);
}

/** Parse one attempt; anything without an id, a target or a timestamp is dropped. */
export function parseSpeakingAttempt(value: unknown): SpeakingAttemptRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  if (typeof record.id !== "string" || !isStorableId(record.id)) return null;
  const at = iso(record.at);
  if (!at) return null;
  if (typeof record.unitId !== "string" || !isStorableId(record.unitId)) return null;
  if (typeof record.exchangeId !== "string" || !isStorableId(record.exchangeId)) return null;
  if (record.source !== "loop" && record.source !== "drill") return null;
  if (!VERDICTS.includes(record.verdict as SpeakingAttemptVerdict)) return null;
  const band =
    typeof record.band === "number" && Number.isInteger(record.band) && record.band >= 1 && record.band <= 7
      ? record.band
      : 0;
  if (band === 0) return null;

  const targetHanzi = text(record.targetHanzi, 80);
  if (!targetHanzi) return null;

  return {
    schema: SPEAKING_ATTEMPT_SCHEMA,
    id: record.id,
    at,
    band,
    unitId: record.unitId,
    exchangeId: record.exchangeId,
    source: record.source,
    sceneTitle: optionalText(record.sceneTitle, 120),
    promptHanzi: text(record.promptHanzi, 160),
    promptPinyin: text(record.promptPinyin, 200),
    promptEn: text(record.promptEn, 300),
    promptAudio: audioPath(record.promptAudio),
    targetHanzi,
    targetPinyin: text(record.targetPinyin, 200),
    targetEn: text(record.targetEn, 300),
    targetAudio: audioPath(record.targetAudio),
    transcript: text(record.transcript, MAX_TRANSCRIPT),
    verdict: record.verdict as SpeakingAttemptVerdict,
    typed: record.typed === true,
    failedCharacters: characters(record.failedCharacters),
    failedTones: failedTones(record.failedTones),
  };
}

/** Re-exported so a producer and its tests mint the same shape. */
export { mintSpeakingAttemptId };

export function parseSpeakingAttempts(raw: string | null): SpeakingAttemptRecord[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const values = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object"
      ? [parsed]
      : [];
  const out: SpeakingAttemptRecord[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const attempt = parseSpeakingAttempt(value);
    if (!attempt || seen.has(attempt.id)) continue;
    seen.add(attempt.id);
    out.push(attempt);
  }
  return out;
}

export function readSpeakingAttempts(storage?: StorageLike | null): SpeakingAttemptRecord[] {
  try {
    return parseSpeakingAttempts(storageOf(storage)?.getItem(SPEAKING_ATTEMPTS_KEY) ?? null);
  } catch {
    return [];
  }
}

function persist(attempts: SpeakingAttemptRecord[], storage?: StorageLike | null): void {
  try {
    storageOf(storage)?.setItem(SPEAKING_ATTEMPTS_KEY, JSON.stringify(attempts));
  } catch {
    // The sheet can still be exported from memory.
  }
}

/** Insert or replace by id, newest first, capped. */
export function saveSpeakingAttempt(
  attempt: SpeakingAttemptRecord,
  storage?: StorageLike | null,
): SpeakingAttemptRecord[] {
  const parsed = parseSpeakingAttempt(attempt);
  if (!parsed) return readSpeakingAttempts(storage);
  const next = [parsed, ...readSpeakingAttempts(storage).filter((item) => item.id !== parsed.id)]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_SPEAKING_ATTEMPTS);
  persist(next, storage);
  return next;
}

/**
 * Mint and store one attempt. The caller passes what it already knows; this
 * fills the id, timestamp and schema so every producer cannot drift.
 */
export function recordSpeakingAttempt(
  draft: SpeakingAttemptDraft,
  options: { at?: Date; storage?: StorageLike | null } = {},
): SpeakingAttemptRecord | null {
  const at = options.at ?? new Date();
  const attempt: SpeakingAttemptRecord = {
    ...draft,
    schema: SPEAKING_ATTEMPT_SCHEMA,
    id: mintSpeakingAttemptId(`${draft.unitId}.${draft.exchangeId}`, at.getTime()),
    at: at.toISOString(),
    sceneTitle: draft.sceneTitle ?? null,
    promptAudio: draft.promptAudio ?? null,
    targetAudio: draft.targetAudio ?? null,
    failedCharacters: draft.failedCharacters ?? [],
    failedTones: draft.failedTones ?? [],
  };
  const parsed = parseSpeakingAttempt(attempt);
  if (!parsed) return null;
  saveSpeakingAttempt(parsed, options.storage);
  return parsed;
}
