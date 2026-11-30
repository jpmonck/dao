/**
 * A human teacher's review of one spoken attempt, kept beside the attempt.
 *
 * ## The handoff, honestly
 *
 * The app cannot send an email and does not pretend to. The learner downloads or
 * copies a sheet, sends it to a person, and types that person's comments back
 * onto the same attempt. That typed record is what persists. It is deliberately
 * manual: a "teacher portal" without teachers would be a worse lie than a form.
 *
 * ## Stable schema (do not rename; add fields instead)
 *
 * A consented recording reviewed by a teacher is the realistic route to the S8
 * human golden set. The exported sheet and this record carry:
 *
 * - `attemptId` + `exchangeId` + `unitId`: the exact item, not a timestamp.
 * - `targetHanzi` / `targetPinyin`: what was supposed to be said.
 * - `words[]`: one entry per target character, with its syllable/tone and the
 *   teacher's `judgement` (`clear` | `unclear` | `not-checked`) and a free note.
 * - `reviewer` and `note`: who judged it and their overall comment.
 * - `at`: when the learner recorded the review.
 *
 * There is no score and no model in this file. A future golden-set importer can
 * key on `attemptId`, join this to `SpeakingAttemptRecord`, and ignore the rest.
 * The browser stores the recogniser transcript, not the learner's audio; the
 * file says so, because consent for a voice recording is different from consent
 * for a transcript.
 */

import { isStorableId } from "@/lib/drills/local-log";
import { parsePinyin } from "@/lib/tutors/session";
import type { SpeakingAttemptRecord } from "./attempts";
import { mintTeacherReviewId } from "./ids";

export const TEACHER_REVIEWS_KEY = "dao.speaking.reviews.v1";
export const TEACHER_REVIEW_SCHEMA = 1;
export const MAX_TEACHER_REVIEWS = 200;

export type WordJudgement = "clear" | "unclear" | "not-checked";

const JUDGEMENTS: readonly WordJudgement[] = ["clear", "unclear", "not-checked"];

export interface TeacherWordReview {
  char: string;
  pinyin: string;
  tone: number | null;
  judgement: WordJudgement;
  note: string;
}

export interface TeacherReview {
  schema: 1;
  kind: "dao.teacher-review";
  id: string;
  attemptId: string;
  exchangeId: string;
  unitId: string;
  band: number;
  attemptAt: string;
  at: string;
  reviewer: string;
  note: string;
  targetHanzi: string;
  targetPinyin: string;
  words: TeacherWordReview[];
}

export interface TeacherReviewInput {
  reviewer: string;
  note: string;
  words: TeacherWordReview[];
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const HAN = /[\u3400-\u9fff]/;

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

function iso(value: unknown): string | null {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return null;
  return value;
}

function tone(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 4
    ? value
    : null;
}

function judgement(value: unknown): WordJudgement {
  return JUDGEMENTS.includes(value as WordJudgement)
    ? (value as WordJudgement)
    : "not-checked";
}

function words(value: unknown): TeacherWordReview[] {
  if (!Array.isArray(value)) return [];
  const out: TeacherWordReview[] = [];
  for (const raw of value.slice(0, 40)) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const char = text(record.char, 8);
    if (!char) continue;
    out.push({
      char,
      pinyin: text(record.pinyin, 40),
      tone: tone(record.tone),
      judgement: judgement(record.judgement),
      note: text(record.note, 200),
    });
  }
  return out;
}

export function parseTeacherReview(value: unknown): TeacherReview | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || !isStorableId(record.id)) return null;
  if (typeof record.attemptId !== "string" || !isStorableId(record.attemptId)) return null;
  if (typeof record.exchangeId !== "string" || !isStorableId(record.exchangeId)) return null;
  if (typeof record.unitId !== "string" || !isStorableId(record.unitId)) return null;
  const at = iso(record.at);
  const attemptAt = iso(record.attemptAt);
  if (!at || !attemptAt) return null;
  const band =
    typeof record.band === "number" && Number.isInteger(record.band) && record.band >= 1 && record.band <= 9
      ? record.band
      : 0;
  if (band === 0) return null;
  const targetHanzi = text(record.targetHanzi, 80);
  if (!targetHanzi) return null;

  return {
    schema: TEACHER_REVIEW_SCHEMA,
    kind: "dao.teacher-review",
    id: record.id,
    attemptId: record.attemptId,
    exchangeId: record.exchangeId,
    unitId: record.unitId,
    band,
    attemptAt,
    at,
    reviewer: text(record.reviewer, 80),
    note: text(record.note, 1200),
    targetHanzi,
    targetPinyin: text(record.targetPinyin, 200),
    words: words(record.words),
  };
}

export function parseTeacherReviews(raw: string | null): TeacherReview[] {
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
  const out: TeacherReview[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const review = parseTeacherReview(value);
    if (!review || seen.has(review.id)) continue;
    seen.add(review.id);
    out.push(review);
  }
  return out;
}

export function readTeacherReviews(storage?: StorageLike | null): TeacherReview[] {
  try {
    return parseTeacherReviews(storageOf(storage)?.getItem(TEACHER_REVIEWS_KEY) ?? null);
  } catch {
    return [];
  }
}

function persist(reviews: TeacherReview[], storage?: StorageLike | null): void {
  try {
    storageOf(storage)?.setItem(TEACHER_REVIEWS_KEY, JSON.stringify(reviews));
  } catch {
    // The form can still show the review; export does not depend on storage.
  }
}

/**
 * One annotation per attempt: saving again replaces the previous review of that
 * exact attempt, never a different exchange.
 */
export function saveTeacherReview(
  review: TeacherReview,
  storage?: StorageLike | null,
): TeacherReview[] {
  const parsed = parseTeacherReview(review);
  if (!parsed) return readTeacherReviews(storage);
  const next = [
    parsed,
    ...readTeacherReviews(storage).filter(
      (item) => item.attemptId !== parsed.attemptId && item.id !== parsed.id,
    ),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, MAX_TEACHER_REVIEWS);
  persist(next, storage);
  return next;
}

export function readTeacherReview(
  attemptId: string,
  storage?: StorageLike | null,
): TeacherReview | null {
  return readTeacherReviews(storage).find((review) => review.attemptId === attemptId) ?? null;
}

/** Build a review from the board's form input. */
export function createTeacherReview(
  attempt: SpeakingAttemptRecord,
  input: TeacherReviewInput,
  at: Date = new Date(),
): TeacherReview {
  return {
    schema: TEACHER_REVIEW_SCHEMA,
    kind: "dao.teacher-review",
    id: mintTeacherReviewId(attempt.id, at.getTime()),
    attemptId: attempt.id,
    exchangeId: attempt.exchangeId,
    unitId: attempt.unitId,
    band: attempt.band,
    attemptAt: attempt.at,
    at: at.toISOString(),
    reviewer: text(input.reviewer, 80),
    note: text(input.note, 1200),
    targetHanzi: attempt.targetHanzi,
    targetPinyin: attempt.targetPinyin,
    words: words(input.words),
  };
}

/**
 * One row per target character. Pinyin is kept whole when the authored line has
 * word-level pinyin (fewer tokens than characters); the tone array still lines up
 * when the parser can do it, so a teacher can mark the character that failed.
 *
 * `reader` is optional and comes from the lazy `lib/i18n/pinyin-reader.ts` in the
 * browser. Without it, a word-level authored pinyin (e.g. `xuéshēng`) cannot be
 * split per character; with it, each row gets its own reading and tone.
 */
export interface ReviewSyllable {
  char: string;
  pinyin: string;
  tone: number | null;
}

export type CharPinyin = (char: string) => string;

export function syllablesFor(
  hanzi: string,
  pinyin: string,
  reader?: CharPinyin,
): ReviewSyllable[] {
  const characters = [...hanzi].filter((char) => HAN.test(char));
  const trimmed = pinyin.trim();
  const tokens = trimmed.length > 0 ? trimmed.split(/\s+/) : [];
  const parsed = trimmed.length > 0 ? parsePinyin(trimmed) : null;
  const parsedTones = parsed?.tones ?? [];

  if (reader) {
    return characters.map((char) => {
      const reading = reader(char).trim();
      const syllable = reading.length > 0 ? parsePinyin(reading) : null;
      const tone = syllable?.tones[0];
      return {
        char,
        pinyin: reading,
        tone: tone !== undefined && tone >= 1 && tone <= 4 ? tone : null,
      };
    });
  }

  if (tokens.length === characters.length) {
    return characters.map((char, index) => {
      const token = tokens[index] ?? "";
      const tokenParsed = parsePinyin(token);
      return {
        char,
        pinyin: token,
        tone: tokenParsed?.tones[0] && tokenParsed.tones[0] >= 1 ? tokenParsed.tones[0] : null,
      };
    });
  }

  return characters.map((char, index) => {
    const parsedTone = parsedTones[index];
    return {
      char,
      pinyin: index === 0 ? trimmed : "",
      tone: parsedTone && parsedTone >= 1 ? parsedTone : null,
    };
  });
}

/** Form state for one attempt, preserving a previously typed judgement. */
export function initialWordReviews(
  syllables: ReviewSyllable[],
  review: TeacherReview | null,
): TeacherWordReview[] {
  return syllables.map((syllable, index) => {
    const existing =
      review?.words.find(
        (word) =>
          word.char === syllable.char &&
          word.pinyin === syllable.pinyin &&
          word.tone === syllable.tone,
      ) ??
      (review?.words[index]?.char === syllable.char ? review.words[index] : undefined);
    return {
      char: syllable.char,
      pinyin: syllable.pinyin,
      tone: syllable.tone,
      judgement: existing?.judgement ?? "not-checked",
      note: existing?.note ?? "",
    };
  });
}
