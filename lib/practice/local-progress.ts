/**
 * Radical practice that belongs to this browser.
 *
 * `/learn` is a nav destination, but its practice loop was cloud-only end to
 * end: `PracticeArena` refused to start without a user id, and every answer
 * went straight to `user_radical_progress`. Signed out the counters were page
 * state; a reload erased them. That is the same failure the legacy lesson page
 * had, one surface over.
 *
 * This module is the device record: per-radical counts, accuracy and earned
 * mastery, plus the XP the sidebar shows. It is written before any account call
 * and read on load, so an anonymous learner keeps real progress and a
 * signed-in learner keeps it when the account service is slow or paused.
 *
 * Accuracy and mastery are deliberately separate. `accuracy` is `correct /
 * practiced`, which one answer can make 100%; `isMastered` is the verdict and
 * needs spaced success (see `MASTERY_MIN_CORRECT`, `SITTING_GAP_MS`). The old
 * store wrote the raw ratio into a field called `mastery`, so every record is
 * re-judged from its counts on read rather than trusted.
 *
 * Shape is one key so the counts and the XP cannot disagree after a failed
 * second write. Unknown fields and malformed rows are dropped on read rather
 * than trusted; a blocked quota returns `saved: false`.
 */

export const LOCAL_RADICAL_KEY = "dao.radicals.v1";
export const RADICALS_CHANGED_EVENT = "dao.radicals.changed";

const MAX_RADICALS = 500;
const RADICAL_ID = /^[\p{L}\p{N}.:_-]{1,64}$/u;
const XP_PER_CORRECT = 10;

/**
 * Mastery is spaced success, not a lucky first answer.
 *
 * The old rule was `correct / practiced`, so one right answer was 100%
 * "mastery" and the sidebar labelled 人 已掌握 after a single click. Mastery
 * now requires all three of:
 *
 *   - at least 3 correct answers,
 *   - spread across at least 2 distinct sittings,
 *   - at 90% accuracy or better.
 *
 * A sitting is defined by time, not by page load: correct answers less than
 * `SITTING_GAP_MS` apart count as one sitting, because a learner answering
 * three cards in a minute has retrieved the character once, from one memory.
 * Days would be stricter but need a calendar and a timezone, and the learner
 * can answer at 23:59 and 00:01. Ten minutes is the smallest gap that can only
 * be crossed by leaving and coming back, and it needs no clock at render time:
 * only the timestamp already stored with the answer.
 */
export const SITTING_GAP_MS = 10 * 60 * 1000;
export const MASTERY_MIN_CORRECT = 3;
export const MASTERY_MIN_SITTINGS = 2;
export const MASTERY_MIN_ACCURACY = 90;

export interface LocalRadicalProgress {
  practiced: number;
  correct: number;
  /**
   * 0–100, `correct / practiced`. This is a measurement, not a verdict: the
   * learner has not mastered the radical until `isMastered` says so, and the
   * UI must call this number accuracy until then.
   */
  accuracy: number;
  /** Distinct sittings that correct answers span (see `SITTING_GAP_MS`). */
  correctSittings: number;
  lastPracticedAt: string | null;
  /** When the most recent correct answer happened; drives the sitting count. */
  lastCorrectAt: string | null;
}

export interface LocalRadicalState {
  radicals: Record<string, LocalRadicalProgress>;
  /** Total XP earned in this browser. */
  xp: number;
}

export interface LocalRadicalWrite {
  /** False when storage was unavailable or refused the write. */
  saved: boolean;
  radical: LocalRadicalProgress | null;
  xp: number;
}

export const EMPTY_RADICAL_STATE: LocalRadicalState = { radicals: {}, xp: 0 };

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function iso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function count(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
    return null;
  }
  return value;
}

function parseRadical(value: unknown): LocalRadicalProgress | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const practiced = count(record.practiced);
  const correct = count(record.correct);
  if (practiced === null || correct === null || correct > practiced) return null;
  /**
   * The stored percentage is never trusted. The old formula wrote
   * `mastery: 100` after one answer, and rows from that era carry no sitting
   * evidence at all, so they read back unmastered and must earn it again.
   * Recomputing here is the migration: no learner keeps a verdict they did
   * not earn, and a malformed or stale number cannot outlive the counts.
   */
  const accuracy = practiced > 0 ? Math.round((correct / practiced) * 100) : 0;
  const correctSittings = Math.min(correct, count(record.correctSittings) ?? 0);
  return {
    practiced,
    correct,
    accuracy,
    correctSittings,
    lastPracticedAt: iso(record.lastPracticedAt),
    lastCorrectAt: iso(record.lastCorrectAt),
  };
}

/** Parse a raw store, dropping malformed rows. Never throws. */
export function parseLocalRadicals(raw: string | null): LocalRadicalState {
  if (!raw) return { radicals: {}, xp: 0 };
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { radicals: {}, xp: 0 };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { radicals: {}, xp: 0 };
  }
  const record = value as Record<string, unknown>;
  const radicals: Record<string, LocalRadicalProgress> = {};
  const rows = record.radicals;
  if (typeof rows === "object" && rows !== null && !Array.isArray(rows)) {
    for (const [id, entry] of Object.entries(rows as Record<string, unknown>)) {
      if (!RADICAL_ID.test(id)) continue;
      const parsed = parseRadical(entry);
      if (parsed) radicals[id] = parsed;
    }
  }
  const xp = count(record.xp) ?? 0;
  return { radicals, xp };
}

export function readLocalRadicals(storage?: Storage): LocalRadicalState {
  const store = storageOf(storage);
  if (!store) return { radicals: {}, xp: 0 };
  try {
    return parseLocalRadicals(store.getItem(LOCAL_RADICAL_KEY));
  } catch {
    return { radicals: {}, xp: 0 };
  }
}

/** The same curve the account XP copy has always used. */
export function levelForXp(totalXp: number): number {
  let level = 1;
  while (totalXp >= 100 * Math.pow(level, 1.5)) level += 1;
  return Math.min(level, 100);
}

/**
 * The only place "mastered" is decided.
 *
 * Accuracy is a measurement; mastery is a verdict, and the verdict needs
 * evidence that survives a break: three correct answers over at least two
 * sittings, still at 90% or better. `mastery` was the old field name for the
 * percentage and one answer could set it to 100; nothing reads that field any
 * more, so every existing record is re-judged by this function.
 */
export function isMastered(progress: LocalRadicalProgress | null | undefined): boolean {
  if (!progress) return false;
  return (
    progress.correct >= MASTERY_MIN_CORRECT &&
    progress.correctSittings >= MASTERY_MIN_SITTINGS &&
    progress.accuracy >= MASTERY_MIN_ACCURACY
  );
}

function write(state: LocalRadicalState, storage?: Storage): boolean {
  const store = storageOf(storage);
  if (!store) return false;
  let radicals = state.radicals;
  const entries = Object.entries(radicals);
  if (entries.length > MAX_RADICALS) {
    entries.sort((a, b) => {
      const left = Date.parse(a[1].lastPracticedAt ?? "") || 0;
      const right = Date.parse(b[1].lastPracticedAt ?? "") || 0;
      return right - left;
    });
    radicals = Object.fromEntries(entries.slice(0, MAX_RADICALS));
  }
  try {
    store.setItem(LOCAL_RADICAL_KEY, JSON.stringify({ radicals, xp: state.xp }));
  } catch {
    return false;
  }
  announce();
  return true;
}

function announce(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(RADICALS_CHANGED_EVENT));
  } catch {
    // A missing event target is not worth failing a saved answer over.
  }
}

/**
 * Record one answered practice item.
 *
 * Local first and always. The account copy is attempted by the caller, after
 * this returns, and a failed account write cannot roll the counters back.
 */
export function recordRadicalAnswer(
  radicalId: string,
  isCorrect: boolean,
  now: Date = new Date(),
  storage?: Storage,
): LocalRadicalWrite {
  if (!RADICAL_ID.test(radicalId)) {
    return { saved: false, radical: null, xp: readLocalRadicals(storage).xp };
  }
  const state = readLocalRadicals(storage);
  const previous = state.radicals[radicalId] ?? {
    practiced: 0,
    correct: 0,
    accuracy: 0,
    correctSittings: 0,
    lastPracticedAt: null,
    lastCorrectAt: null,
  };
  const practiced = previous.practiced + 1;
  const correct = previous.correct + (isCorrect ? 1 : 0);
  /**
   * A correct answer starts a new sitting only when it follows the previous
   * correct one by `SITTING_GAP_MS`. A wrong answer neither ends a sitting nor
   * starts one: the same retrieval a minute later is still the same sitting.
   */
  let correctSittings = previous.correctSittings;
  if (isCorrect) {
    const previousAt = previous.lastCorrectAt ? Date.parse(previous.lastCorrectAt) : null;
    const sameSitting =
      previousAt !== null && now.getTime() - previousAt < SITTING_GAP_MS;
    if (!sameSitting) correctSittings += 1;
  }
  const radical: LocalRadicalProgress = {
    practiced,
    correct,
    accuracy: Math.round((correct / practiced) * 100),
    correctSittings,
    lastPracticedAt: now.toISOString(),
    lastCorrectAt: isCorrect ? now.toISOString() : previous.lastCorrectAt,
  };
  const xp = state.xp + (isCorrect ? XP_PER_CORRECT : 0);
  const saved = write(
    { radicals: { ...state.radicals, [radicalId]: radical }, xp },
    storage,
  );
  return { saved, radical, xp };
}

export function clearLocalRadicals(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(LOCAL_RADICAL_KEY);
  } catch {
    // Ignore.
  }
  announce();
}
