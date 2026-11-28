/**
 * What to write next.
 *
 * The writing drill can grade a character, but a drill is not a course: with no
 * queue it can only practise whatever the radical browser happened to select.
 * This module turns the 1,200 characters the HSK syllabus requires by hand into
 * a session — new characters in course order, and old ones back when they are
 * due — and records the result in the browser, because practice works without
 * an account.
 *
 * Two rules are deliberate:
 *
 * 1. New characters come in band order, then frequency order inside a band. A
 *    learner is not handed a band-7 character on day one.
 *
 * 2. A character is learned after two passes on separate attempts, not one. One
 *    pass is a lucky hand; the second is memory.
 *
 * Nothing here is a claim about stroke order. It counts shape matches.
 */

export const WRITING_PROGRESS_KEY = "dao.writing.v1";

/** Passes needed before a character counts as learned. */
export const PASSES_TO_LEARN = 2;

/** Session length. Twelve characters is about five minutes at a beginner's pace. */
export const SESSION_SIZE = 12;

/** Share of a session that may be review when new characters are available. */
export const MAX_REVIEW_SHARE = 0.5;

/** Share of a band that must be learned before the next band opens. */
export const BAND_UNLOCK_SHARE = 0.8;

/** Days before a learned character comes back, by number of passes. */
const REVIEW_DAYS = [2, 5, 12, 30] as const;

const MAX_PROGRESS_ENTRIES = 1500;

export interface WritingItem {
  hanzi: string;
  pinyin: string;
  band: number;
  /** Short English gloss, when the index has one. */
  gloss?: string;
}

export interface WritingRecord {
  /** Shape matches. */
  passes: number;
  attempts: number;
  /** When it was last attempted, ms since epoch. */
  lastAt: number;
}

export type WritingProgress = Record<string, WritingRecord>;

export function reviewIntervalMs(passes: number): number {
  const days = REVIEW_DAYS[Math.min(Math.max(passes, 1), REVIEW_DAYS.length) - 1]!;
  return days * 24 * 60 * 60 * 1000;
}

export function isLearned(record: WritingRecord | undefined): boolean {
  return (record?.passes ?? 0) >= PASSES_TO_LEARN;
}

/** Due for review: learned, and past its interval. */
export function isDue(record: WritingRecord | undefined, now: number): boolean {
  if (!record || !isLearned(record)) return false;
  return record.lastAt + reviewIntervalMs(record.passes) <= now;
}

export function parseWritingProgress(raw: string | null): WritingProgress {
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const progress: WritingProgress = {};
  for (const [hanzi, entry] of Object.entries(value as Record<string, unknown>)) {
    // Only single characters: this file is not a place for anything else.
    if ([...hanzi].length !== 1) continue;
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<WritingRecord>;
    if (
      typeof record.passes !== "number" ||
      typeof record.attempts !== "number" ||
      typeof record.lastAt !== "number" ||
      !Number.isFinite(record.passes) ||
      !Number.isFinite(record.attempts) ||
      !Number.isFinite(record.lastAt)
    ) {
      continue;
    }
    progress[hanzi] = {
      passes: Math.max(0, Math.floor(record.passes)),
      attempts: Math.max(0, Math.floor(record.attempts)),
      lastAt: Math.max(0, Math.floor(record.lastAt)),
    };
  }
  return progress;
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

export function readWritingProgress(storage?: Storage): WritingProgress {
  const store = storageOf(storage);
  if (!store) return {};
  try {
    return parseWritingProgress(store.getItem(WRITING_PROGRESS_KEY));
  } catch {
    return {};
  }
}

/**
 * Record one attempt. Written even when blocked storage throws, so the session
 * in memory still advances — but the returned copy is what the caller should
 * trust, since a rejected write means the next visit starts over.
 */
export function recordWritingAttempt(
  hanzi: string,
  passed: boolean,
  progress: WritingProgress,
  now = Date.now(),
): WritingProgress {
  if ([...hanzi].length !== 1) return progress;
  const previous = progress[hanzi] ?? { passes: 0, attempts: 0, lastAt: 0 };
  const next: WritingProgress = {
    ...progress,
    [hanzi]: {
      passes: previous.passes + (passed ? 1 : 0),
      attempts: previous.attempts + 1,
      lastAt: now,
    },
  };

  const entries = Object.entries(next);
  if (entries.length > MAX_PROGRESS_ENTRIES) {
    // Keep the most recently touched; the rest can be written again.
    entries.sort((a, b) => b[1].lastAt - a[1].lastAt);
    return Object.fromEntries(entries.slice(0, MAX_PROGRESS_ENTRIES));
  }
  return next;
}

export function saveWritingProgress(progress: WritingProgress, storage?: Storage): boolean {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(WRITING_PROGRESS_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

/** Progress within one band, for the header. */
export function bandProgress(items: readonly WritingItem[], progress: WritingProgress, band: number) {
  const inBand = items.filter((item) => item.band === band);
  const learned = inBand.filter((item) => isLearned(progress[item.hanzi])).length;
  return { learned, total: inBand.length };
}

/**
 * The lowest band that still has unlearned characters, respecting the unlock
 * share. Band order is the syllabus's; a learner who has learned 80% of band 1
 * starts to see band 2 alongside the rest of band 1.
 */
export function openBands(items: readonly WritingItem[], progress: WritingProgress): number[] {
  const bands = [...new Set(items.map((item) => item.band))].sort((a, b) => a - b);
  const open: number[] = [];
  for (const band of bands) {
    open.push(band);
    const inBand = items.filter((item) => item.band === band);
    const learned = inBand.filter((item) => isLearned(progress[item.hanzi])).length;
    if (learned / Math.max(1, inBand.length) < BAND_UNLOCK_SHARE) break;
  }
  return open;
}

/**
 * The next characters to write, in the order they should be written.
 *
 * Due reviews come first, capped at half the session, so a learner who is behind
 * on review still meets new characters; then new characters in band and
 * frequency order. Returns fewer than `size` only when the pool is exhausted.
 */
export function selectSession(
  items: readonly WritingItem[],
  progress: WritingProgress,
  now = Date.now(),
  size = SESSION_SIZE,
): WritingItem[] {
  const open = new Set(openBands(items, progress));
  const pool = items.filter((item) => open.has(item.band));

  const reviews = pool
    .filter((item) => isDue(progress[item.hanzi], now))
    .sort((a, b) => (progress[a.hanzi]!.lastAt ?? 0) - (progress[b.hanzi]!.lastAt ?? 0));

  const reviewCap = Math.max(1, Math.floor(size * MAX_REVIEW_SHARE));
  const picked = reviews.slice(0, reviewCap);

  const chosen = new Set(picked.map((item) => item.hanzi));
  // `items` is ordered by band then frequency by the loader; keep that order.
  for (const item of pool) {
    if (picked.length >= size) break;
    if (chosen.has(item.hanzi)) continue;
    if (isLearned(progress[item.hanzi])) continue;
    picked.push(item);
    chosen.add(item.hanzi);
  }

  return picked;
}

/** How far through the whole writing list a learner is. */
export function overallProgress(items: readonly WritingItem[], progress: WritingProgress) {
  const learned = items.filter((item) => isLearned(progress[item.hanzi])).length;
  return { learned, total: items.length };
}
