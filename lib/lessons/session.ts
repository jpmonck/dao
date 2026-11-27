/**
 * Lesson session telemetry — pure helpers.
 *
 * A session is an append-only list of `LessonEvent`s plus the lesson script it
 * belongs to. Everything here is deterministic and free of React, `node:fs`
 * and network access so the same code runs in the API route, in tests and in
 * the offline report script.
 *
 * Persistence mirrors `public.hsk_lesson_sessions`
 * (scripts/011_hsk_spine_schema.sql): `payload.events` holds the events,
 * `duration_seconds` / `segments_completed` are derived summaries, and
 * `ended_at` is set when the learner (or the player) closes the session.
 *
 * `at` is an absolute epoch timestamp in milliseconds. Keeping it absolute is
 * what makes `startedAt` meaningful without a second clock.
 */

import type {
  AudioSegment,
  LessonScript,
  LessonSectionId,
  LessonTarget,
} from "@/lib/audio/types";
import type { Rating } from "@/lib/spaced-repetition";

/** Hard cap on stored events per session. Mirrors the API's 400 rejection. */
export const MAX_SESSION_EVENTS = 5_000;

export const LESSON_EVENT_TYPES = [
  "start",
  "segment",
  "answer",
  "abandon",
  "complete",
] as const;

export type LessonEventType = (typeof LESSON_EVENT_TYPES)[number];

export interface LessonEvent {
  type: LessonEventType;
  /** Epoch milliseconds. Must never decrease within a session. */
  at: number;
  segmentId?: string;
  correct?: boolean;
  payload?: Record<string, unknown>;
}

export interface LessonSessionSummary {
  unitId: string;
  /** ISO-8601, taken from the first event. `null` when there are no events. */
  startedAt: string | null;
  listenedMs: number;
  /** Distinct script segments reached / total segments, clamped to 0..1. */
  completionRatio: number;
  /** Sections reached, in script order. Skipped sections are filled in. */
  sectionsReached: LessonSectionId[];
  /** Answer attempts, including retries within a segment. */
  answered: number;
  correct: number;
  /** correct / answered, 0 when nothing was answered. */
  accuracy: number;
  /** Last section reached when the session did not finish, else `null`. */
  droppedOffAtSection: LessonSectionId | null;
}

export interface ProgressUpdate {
  wordId: string;
  /** Again = 1, Hard = 2, Good = 3 (Easy is never inferred from a lesson). */
  rating: Rating;
}

export type EventValidation =
  | { ok: true; events: LessonEvent[] }
  | { ok: false; error: string };

const SECTION_LABELS: Record<LessonSectionId, string> = {
  warmup: "Warm up",
  ear: "Ear",
  mouth: "Mouth",
  tone: "Tone pairs",
  chunk: "Chunks",
  exchange: "Exchange",
  recall: "Recall",
  close: "Close",
};

function sectionOrder(script: LessonScript): LessonSectionId[] {
  if (script.sections.length > 0) return script.sections.map((s) => s.id);
  const out: LessonSectionId[] = [];
  for (const segment of script.segments) {
    if (!out.includes(segment.section)) out.push(segment.section);
  }
  return out;
}

function sectionLabel(
  script: LessonScript,
  section: LessonSectionId,
): string {
  const found = script.sections.find((s) => s.id === section);
  return found?.label ?? SECTION_LABELS[section] ?? section;
}

function lowerFirst(text: string): string {
  if (!text) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function finiteAt(event: LessonEvent): number {
  return Number.isFinite(event.at) ? event.at : 0;
}

/** Segment ids reached by a `segment` or `answer` event. */
function reachedSegmentIds(
  script: LessonScript,
  events: LessonEvent[],
): Set<string> {
  const known = new Set(script.segments.map((s) => s.id));
  const reached = new Set<string>();
  for (const event of events) {
    if (event.type !== "segment" && event.type !== "answer") continue;
    if (!event.segmentId || !known.has(event.segmentId)) continue;
    reached.add(event.segmentId);
  }
  return reached;
}

function reachedSections(
  script: LessonScript,
  events: LessonEvent[],
): LessonSectionId[] {
  const byId = new Map(script.segments.map((s) => [s.id, s]));
  const reached = new Set<LessonSectionId>();
  for (const event of events) {
    if (event.type !== "segment" && event.type !== "answer") continue;
    if (!event.segmentId) continue;
    const segment = byId.get(event.segmentId);
    if (segment) reached.add(segment.section);
  }

  const order = sectionOrder(script);
  let highest = -1;
  order.forEach((id, index) => {
    if (reached.has(id)) highest = index;
  });
  return highest < 0 ? [] : order.slice(0, highest + 1);
}

/**
 * Distinct lesson segments completed. Used for
 * `hsk_lesson_sessions.segments_completed`, so unknown ids are ignored rather
 * than inflating the count.
 */
export function completedSegmentCount(
  script: LessonScript,
  events: LessonEvent[],
): number {
  return reachedSegmentIds(script, events).size;
}

export function summariseSession(
  script: LessonScript,
  events: LessonEvent[],
): LessonSessionSummary {
  const ordered = events.slice().sort((a, b) => finiteAt(a) - finiteAt(b));
  const firstAt = ordered.length > 0 ? finiteAt(ordered[0]) : null;
  const lastAt =
    ordered.length > 0 ? finiteAt(ordered[ordered.length - 1]) : null;

  const listenedMs =
    firstAt === null || lastAt === null ? 0 : Math.max(0, lastAt - firstAt);

  const completed = completedSegmentCount(script, ordered);
  const totalSegments = script.segments.length;
  const completionRatio =
    totalSegments === 0
      ? 0
      : Math.min(1, Math.max(0, completed / totalSegments));

  const sections = reachedSections(script, ordered);
  const finished = ordered.some((event) => event.type === "complete");
  const droppedOffAtSection =
    finished || sections.length === 0 ? null : sections[sections.length - 1];

  let answered = 0;
  let correct = 0;
  for (const event of ordered) {
    if (event.type !== "answer") continue;
    answered += 1;
    if (event.correct === true) correct += 1;
  }

  return {
    unitId: script.unitId,
    startedAt:
      firstAt === null || !Number.isFinite(firstAt)
        ? null
        : new Date(firstAt).toISOString(),
    listenedMs,
    completionRatio,
    sectionsReached: sections,
    answered,
    correct,
    accuracy: answered === 0 ? 0 : correct / answered,
    droppedOffAtSection,
  };
}

function normalise(value: string | undefined): string {
  return (value ?? "").trim();
}

/**
 * Map an expectation segment back to the syllabus word it tests.
 *
 * The script builder does not stamp `wordId` onto segments, so this matches on
 * the expectation's answer first (hanzi for production prompts), then pinyin
 * (tone identification repeats the pinyin as its answer), then gloss. A match
 * is only accepted when it identifies exactly one target; ambiguous pinyin
 * (homophones are common) is skipped rather than guessed.
 */
function targetForSegment(
  segment: AudioSegment,
  targets: LessonTarget[],
): LessonTarget | null {
  const expect = segment.expect;
  if (!expect) return null;

  const answer = normalise(expect.answer);
  if (answer) {
    const byHanzi = targets.filter((target) => target.hanzi === answer);
    if (byHanzi.length === 1) return byHanzi[0];
  }

  const pinyin = normalise(expect.pinyin);
  if (pinyin) {
    const byPinyin = targets.filter((target) => target.pinyin === pinyin);
    if (byPinyin.length === 1) return byPinyin[0];
  }

  const gloss = normalise(expect.gloss);
  if (gloss) {
    const byGloss = targets.filter((target) => target.gloss === gloss);
    if (byGloss.length === 1) return byGloss[0];
  }

  return null;
}

/**
 * Turn expectation results into review-queue updates.
 *
 * Only words that were actually tested get an update. For each word the first
 * attempt decides the rating:
 *   - correct on the first try            -> Good (3)
 *   - correct only after a wrong attempt  -> Hard (2)
 *   - never correct                       -> Again (1)
 */
export function toProgressUpdates(
  script: LessonScript,
  events: LessonEvent[],
  targets: LessonTarget[],
): ProgressUpdate[] {
  if (targets.length === 0) return [];

  const bySegment = new Map(script.segments.map((s) => [s.id, s]));
  const attempts = new Map<string, boolean[]>();

  for (const event of events) {
    if (!event.segmentId) continue;
    if (typeof event.correct !== "boolean") continue;
    // `answer` is the documented result carrier; a `segment` event is accepted
    // too because players sometimes report the result when the gap closes.
    if (event.type !== "answer" && event.type !== "segment") continue;

    const segment = bySegment.get(event.segmentId);
    if (!segment) continue;
    const target = targetForSegment(segment, targets);
    if (!target) continue;

    const list = attempts.get(target.wordId) ?? [];
    list.push(event.correct);
    attempts.set(target.wordId, list);
  }

  const updates: ProgressUpdate[] = [];
  for (const target of targets) {
    const results = attempts.get(target.wordId);
    if (!results || results.length === 0) continue;

    let rating: Rating;
    if (results[0]) {
      // The first attempt was already correct.
      rating = 3;
    } else if (results.some(Boolean)) {
      // Recovered after a wrong first choice.
      rating = 2;
    } else {
      rating = 1;
    }
    updates.push({ wordId: target.wordId, rating });
  }
  return updates;
}

/** A session with nothing but a start marker (or nothing at all). */
export function isEmptySession(events: LessonEvent[]): boolean {
  return events.every((event) => event.type === "start");
}

/**
 * Plain-English drop-off line for dashboards and the session list.
 * e.g. "Stopped during tone pairs, 6 minutes in".
 */
export function describeDropoff(
  script: LessonScript,
  events: LessonEvent[],
): string {
  if (isEmptySession(events)) return "No activity recorded";
  if (events.some((event) => event.type === "complete")) {
    return "Completed the whole lesson";
  }

  const summary = summariseSession(script, events);
  const minutes = Math.round(summary.listenedMs / 60_000);
  const timePhrase =
    minutes >= 1
      ? `${minutes} minute${minutes === 1 ? "" : "s"} in`
      : "in the first minute";

  if (!summary.droppedOffAtSection) {
    return `Stopped ${timePhrase}`;
  }

  const label = lowerFirst(
    sectionLabel(script, summary.droppedOffAtSection),
  );
  return `Stopped during ${label}, ${timePhrase}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validate untrusted client events. The API maps a failure to HTTP 400.
 *
 * Rules: known `type`, finite non-negative `at`, non-decreasing `at`, optional
 * `segmentId` / `correct` / `payload` of the right shape, and at most
 * `MAX_SESSION_EVENTS` events.
 */
export function validateEvents(input: unknown): EventValidation {
  if (!Array.isArray(input)) {
    return { ok: false, error: "events must be an array." };
  }
  if (input.length > MAX_SESSION_EVENTS) {
    return {
      ok: false,
      error: `Too many events: ${input.length} (limit ${MAX_SESSION_EVENTS}).`,
    };
  }

  const knownTypes = new Set<string>(LESSON_EVENT_TYPES);
  const events: LessonEvent[] = [];
  let previousAt = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < input.length; index += 1) {
    const raw = input[index];
    if (!isRecord(raw)) {
      return { ok: false, error: `Event ${index} must be an object.` };
    }

    const { type, at, segmentId, correct, payload } = raw;

    if (typeof type !== "string" || !knownTypes.has(type)) {
      return {
        ok: false,
        error: `Event ${index} has an unknown type. Expected start | segment | answer | abandon | complete.`,
      };
    }

    if (typeof at !== "number" || !Number.isFinite(at) || at < 0) {
      return {
        ok: false,
        error: `Event ${index} has an invalid 'at'. Expected a non-negative epoch-millisecond number.`,
      };
    }

    if (at < previousAt) {
      return {
        ok: false,
        error: `Event ${index} is out of order: 'at' must not decrease.`,
      };
    }

    if (
      segmentId !== undefined &&
      (typeof segmentId !== "string" || segmentId.length === 0 || segmentId.length > 128)
    ) {
      return {
        ok: false,
        error: `Event ${index} has an invalid 'segmentId'.`,
      };
    }

    if (correct !== undefined && typeof correct !== "boolean") {
      return {
        ok: false,
        error: `Event ${index} has an invalid 'correct'. Expected a boolean.`,
      };
    }

    if (payload !== undefined && !isRecord(payload)) {
      return {
        ok: false,
        error: `Event ${index} has an invalid 'payload'. Expected an object.`,
      };
    }

    const event: LessonEvent = { type: type as LessonEventType, at };
    if (typeof segmentId === "string") event.segmentId = segmentId;
    if (typeof correct === "boolean") event.correct = correct;
    if (isRecord(payload)) event.payload = payload;

    previousAt = at;
    events.push(event);
  }

  return { ok: true, events };
}
