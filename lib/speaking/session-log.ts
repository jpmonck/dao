/**
 * What the examiner noticed, across loops rather than inside one.
 *
 * The scorecard already names the characters that did not land in *this* loop,
 * and the practice log already records the latest answer to each prompt. Both
 * are per-item. Neither can answer the question a learner actually has after
 * three loops: *which characters keep not landing?* Four separate loops of
 * four lines each can miss 我 every time and still look like four unrelated bad
 * days.
 *
 * So this is a session record, not an evidence record:
 *
 *  - One entry per completed loop, with the error events it produced.
 *  - An error event is a character the recogniser did not transcribe on a line
 *    the learner answered with speech. An empty answer is excluded: that is a
 *    microphone result, and it is already said to be one.
 *  - Nothing here is evidence of a milestone. A pattern is a plan for the next
 *    loop, and the copy says as much. The measured record stays in
 *    `lib/drills/local-log.ts`, which is what `measureMilestones` reads.
 *
 * The store is the browser, bounded to the last `MAX_SESSIONS` loops, and
 * idempotent on the loop's own timestamp so a double invocation cannot count
 * one loop twice and invent a pattern.
 */

import type { LoopScorecard } from "./score";

export const SPEAKING_SESSIONS_KEY = "dao.speaking.sessions.v1";

/** Twenty-four loops is a month of daily practice at one loop a day. */
export const MAX_SESSIONS = 24;

/** One miss is a bad day. The same character twice is a pattern worth naming. */
export const RECURRING_MIN_SESSIONS = 2;

export interface SpeakingErrorEvent {
  kind: "character";
  /** The expected character the recogniser did not produce. */
  hanzi: string;
  /** Its tone, when the expected pinyin parsed cleanly. */
  tone: number | null;
  unitId: string;
}

export interface SpeakingSession {
  /** `<at>|<band>|<seed>`. Stable for a completed loop, so appending twice is a no-op. */
  id: string;
  at: string;
  band: number;
  seed: number;
  exchanges: number;
  understood: number;
  /** Lines answered with speech, whether or not they were understood. */
  spoken: number;
  /** Lines answered by typing. They are rehearsal and never error events. */
  typed: number;
  errorEvents: SpeakingErrorEvent[];
}

export interface RecurringCharacter {
  hanzi: string;
  /** How many distinct sessions this character failed in. */
  sessions: number;
  /** The tones the expected syllables carry, distinct and ascending. */
  tones: number[];
  /**
   * The unit whose scene produced the earliest miss.
   *
   * Carried so tomorrow's plan can name a place to practise rather than only a
   * character. The syllabus is the mapping from "what went wrong" to "what to
   * open", and it is not derivable from the character alone.
   */
  unitId: string;
}

/** `<unitId>.<turnIndex>`, so the unit is everything before the last dot. */
function unitOf(exchangeId: string): string {
  const dot = exchangeId.lastIndexOf(".");
  return dot > 0 ? exchangeId.slice(0, dot) : exchangeId;
}

/**
 * One completed loop as a session. Pure: it reads the scorecard and nothing
 * else, so the browser and a test build the same record from the same loop.
 */
export function sessionFromScorecard(
  card: LoopScorecard,
  loop: { band: number; seed: number },
): SpeakingSession {
  const errorEvents: SpeakingErrorEvent[] = [];
  for (const line of card.lines) {
    // Understood: nothing to examine. Empty: a microphone result, not a
    // language one, so it is never written as a character error. Typed answers
    // are rehearsal, and a typed miss says nothing about speech.
    if (line.verdict === "understood" || line.verdict === "empty" || line.typed) continue;
    for (const failed of line.failedCharacters) {
      if (!failed.char) continue;
      errorEvents.push({
        kind: "character",
        hanzi: failed.char,
        tone: failed.tone,
        unitId: unitOf(line.exchangeId),
      });
    }
  }

  return {
    id: `${card.at}|${loop.band}|${loop.seed}`,
    at: card.at,
    band: loop.band,
    seed: loop.seed,
    exchanges: card.exchanges,
    understood: card.understood,
    spoken: card.spokenCount,
    typed: card.typedCount,
    errorEvents,
  };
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

function isTone(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5);
}

function parseSession(value: unknown): SpeakingSession | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.length === 0) return null;
  if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;
  const numbers = ["band", "seed", "exchanges", "understood", "spoken", "typed"] as const;
  for (const key of numbers) {
    const candidate = record[key];
    if (typeof candidate !== "number" || !Number.isFinite(candidate) || candidate < 0) return null;
  }
  if (!Array.isArray(record.errorEvents)) return null;

  const errorEvents: SpeakingErrorEvent[] = [];
  for (const entry of record.errorEvents) {
    if (typeof entry !== "object" || entry === null) continue;
    const event = entry as Record<string, unknown>;
    if (event.kind !== "character") continue;
    if (typeof event.hanzi !== "string" || event.hanzi.length === 0) continue;
    if (!isTone(event.tone)) continue;
    if (typeof event.unitId !== "string" || event.unitId.length === 0) continue;
    errorEvents.push({
      kind: "character",
      hanzi: event.hanzi,
      tone: event.tone,
      unitId: event.unitId,
    });
  }

  return {
    id: record.id,
    at: record.at,
    band: record.band as number,
    seed: record.seed as number,
    exchanges: record.exchanges as number,
    understood: record.understood as number,
    spoken: record.spoken as number,
    typed: record.typed as number,
    errorEvents,
  };
}

export function readSpeakingSessions(storage?: Storage): SpeakingSession[] {
  const store = storageOf(storage);
  if (!store) return [];
  let raw: string | null;
  try {
    raw = store.getItem(SPEAKING_SESSIONS_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const sessions: SpeakingSession[] = [];
  for (const entry of parsed) {
    const session = parseSession(entry);
    if (session) sessions.push(session);
  }
  return sessions.sort((left, right) => left.at.localeCompare(right.at));
}

export interface SessionWrite {
  sessions: SpeakingSession[];
  /** True when this browser refused to keep it. */
  saved: boolean;
}

/**
 * Append one loop. Same id replaces rather than duplicates, which is what
 * makes a double invocation harmless, and the oldest sessions fall off past
 * the cap.
 */
export function appendSpeakingSession(
  session: SpeakingSession,
  storage?: Storage,
): SessionWrite {
  const existing = readSpeakingSessions(storage);
  const merged = [...existing.filter((entry) => entry.id !== session.id), session]
    .sort((left, right) => left.at.localeCompare(right.at))
    .slice(-MAX_SESSIONS);

  const store = storageOf(storage);
  if (!store) return { sessions: merged, saved: false };
  try {
    store.setItem(SPEAKING_SESSIONS_KEY, JSON.stringify(merged));
    return { sessions: merged, saved: true };
  } catch {
    // Blocked or full storage must not break the scorecard, which is already
    // on screen by the time this runs.
    return { sessions: merged, saved: false };
  }
}

/**
 * The characters missed in at least `minimum` distinct loops, worst first.
 *
 * Ordering is by number of loops, then by tone so a learner working one tone at
 * a time gets those together, then by the character itself so the list is
 * deterministic rather than dependent on insertion order.
 */
export function recurringCharacters(
  sessions: ReadonlyArray<SpeakingSession>,
  options: { minimum?: number; limit?: number } = {},
): RecurringCharacter[] {
  const minimum = Math.max(2, options.minimum ?? RECURRING_MIN_SESSIONS);
  const limit = Math.max(1, options.limit ?? 5);

  const byCharacter = new Map<
    string,
    { sessions: Set<string>; tones: Set<number>; unitId: string }
  >();
  for (const session of sessions) {
    for (const event of session.errorEvents) {
      const entry = byCharacter.get(event.hanzi) ?? {
        sessions: new Set<string>(),
        tones: new Set<number>(),
        unitId: event.unitId,
      };
      entry.sessions.add(session.id);
      if (event.tone !== null) entry.tones.add(event.tone);
      byCharacter.set(event.hanzi, entry);
    }
  }

  const recurring: RecurringCharacter[] = [];
  for (const [hanzi, entry] of byCharacter) {
    if (entry.sessions.size < minimum) continue;
    recurring.push({
      hanzi,
      sessions: entry.sessions.size,
      tones: [...entry.tones].sort((left, right) => left - right),
      unitId: entry.unitId,
    });
  }

  return recurring
    .sort(
      (left, right) =>
        right.sessions - left.sessions ||
        (left.tones[0] ?? 0) - (right.tones[0] ?? 0) ||
        left.hanzi.localeCompare(right.hanzi),
    )
    .slice(0, limit);
}
