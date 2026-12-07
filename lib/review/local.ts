/**
 * Account-free spaced review.
 *
 * FSRS is pure, so it can run entirely in the browser. Cards and a small word
 * snapshot live in local storage; nothing here talks to the server. The
 * snapshot is intentional: a review should not need a network round-trip to
 * show the word, and a deleted or blocked API must not strand the queue.
 */

import { isUnitComplete } from "@/lib/hsk/local-progress";
import {
  createEmptyCard,
  schedule,
  type CardState,
  type FsrsCard,
  type Rating,
} from "@/lib/spaced-repetition/fsrs";

export const LOCAL_REVIEW_KEY = "dao.review.v1";
const MAX_CARDS = 2000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * New cards released on one day.
 *
 * This matches the two limits the rest of the app already uses: `composePlan`
 * introduces at most eight new cards a day by default, and the signed-in queue
 * caps fresh cards at 20% of its 40-card limit — also eight. Seeding a whole
 * unit at once without this would hand FSRS a 60-card wall; the cap spreads the
 * same cards over the following days instead of dropping them.
 */
export const NEW_CARDS_PER_DAY = 8;

export interface ReviewWordSeed {
  id: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  unitId: string;
  /**
   * The recorded clip for this word, when the syllabus has one.
   *
   * Cards live in localStorage so they survive a lost connection, and the clip
   * path is content-addressed and never changes, so storing it is safe. A card
   * seeded before this field existed simply plays browser speech until the
   * word is re-seeded; nothing breaks.
   */
  audioUrl?: string;
}

export interface LocalReviewCard {
  wordId: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  unitId: string;
  audioUrl?: string;
  card: FsrsCard;
}

interface StoredCard {
  wordId: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  unitId: string;
  audioUrl?: string;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: CardState;
  lastReview: string | null;
}

const CARD_STATES: readonly CardState[] = ["new", "learning", "review", "relearning"];

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * A clip path from storage, validated before it reaches an `<audio src>`.
 *
 * The value round-trips through localStorage, which any script on the origin
 * can write, so it is treated as untrusted: same-origin `/audio/…` or an https
 * URL, nothing else.
 */
function clipUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 200) return null;
  if (value.startsWith("/audio/")) return value.includes("..") ? null : value;
  if (value.startsWith("https://")) return value;
  return null;
}

function iso(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function serialize(card: LocalReviewCard): StoredCard {
  return {
    wordId: card.wordId,
    hanzi: card.hanzi,
    pinyin: card.pinyin,
    gloss: card.gloss,
    band: card.band,
    unitId: card.unitId,
    ...(card.audioUrl ? { audioUrl: card.audioUrl } : {}),
    due: card.card.due.toISOString(),
    stability: card.card.stability,
    difficulty: card.card.difficulty,
    elapsedDays: card.card.elapsedDays,
    scheduledDays: card.card.scheduledDays,
    reps: card.card.reps,
    lapses: card.card.lapses,
    state: card.card.state,
    lastReview: card.card.lastReview ? card.card.lastReview.toISOString() : null,
  };
}

function parseCard(value: unknown): LocalReviewCard | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.wordId !== "string" || record.wordId.length === 0) return null;
  if (typeof record.hanzi !== "string" || record.hanzi.length === 0) return null;
  if (typeof record.pinyin !== "string") return null;
  if (typeof record.gloss !== "string") return null;
  if (typeof record.band !== "number" || !Number.isInteger(record.band) || record.band < 1 || record.band > 7) {
    return null;
  }
  if (typeof record.unitId !== "string") return null;
  const due = iso(record.due);
  const lastReview = record.lastReview === null ? null : iso(record.lastReview);
  if (!due || (record.lastReview !== null && !lastReview)) return null;
  const state = CARD_STATES.includes(record.state as CardState)
    ? (record.state as CardState)
    : "new";

  return {
    wordId: record.wordId,
    hanzi: record.hanzi,
    pinyin: record.pinyin,
    gloss: record.gloss,
    band: record.band,
    unitId: record.unitId,
    ...(clipUrl(record.audioUrl) ? { audioUrl: clipUrl(record.audioUrl) as string } : {}),
    card: {
      due: new Date(due),
      stability: Math.max(0, finite(record.stability)),
      difficulty: Math.max(0, finite(record.difficulty)),
      elapsedDays: Math.max(0, Math.round(finite(record.elapsedDays))),
      scheduledDays: Math.max(0, Math.round(finite(record.scheduledDays))),
      reps: Math.max(0, Math.round(finite(record.reps))),
      lapses: Math.max(0, Math.round(finite(record.lapses))),
      state,
      lastReview: lastReview ? new Date(lastReview) : null,
    },
  };
}

export function parseLocalReviewCards(raw: string | null): LocalReviewCard[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value
    .map(parseCard)
    .filter((card): card is LocalReviewCard => card !== null)
    .slice(-MAX_CARDS);
}

export function readLocalReviewCards(storage?: Storage): LocalReviewCard[] {
  const store = storageOf(storage);
  if (!store) return [];
  try {
    return parseLocalReviewCards(store.getItem(LOCAL_REVIEW_KEY));
  } catch {
    return [];
  }
}

/**
 * Persist the collection. Returns false when the browser refused the write, so
 * a caller that is about to claim "saved" can tell the truth instead.
 */
export function writeLocalReviewCards(
  cards: ReadonlyArray<LocalReviewCard>,
  storage?: Storage,
): boolean {
  const store = storageOf(storage);
  if (!store) return false;
  try {
    store.setItem(LOCAL_REVIEW_KEY, JSON.stringify(cards.slice(-MAX_CARDS).map(serialize)));
    return true;
  } catch {
    // Blocked storage must not break the session.
    return false;
  }
}

export function clearLocalReviewCards(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(LOCAL_REVIEW_KEY);
  } catch {
    // Ignore.
  }
}

/** Cards whose due date has arrived, oldest due first. */
export function dueLocalReviewCards(
  cards: ReadonlyArray<LocalReviewCard>,
  now: Date = new Date(),
): LocalReviewCard[] {
  return cards
    .filter((card) => card.card.due.getTime() <= now.getTime())
    .sort((a, b) => a.card.due.getTime() - b.card.due.getTime());
}

export function nextLocalReviewDue(cards: ReadonlyArray<LocalReviewCard>): Date | null {
  const times = cards.map((card) => card.card.due.getTime());
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

/** Create new cards for words not already in the collection, due immediately. */
export function seedLocalReviewCards(
  words: ReadonlyArray<ReviewWordSeed>,
  existing: ReadonlyArray<LocalReviewCard>,
  now: Date = new Date(),
): LocalReviewCard[] {
  const known = new Set(existing.map((card) => card.wordId));
  const additions = words
    .filter((word) => !known.has(word.id))
    .map((word) => ({
      wordId: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.gloss,
      band: word.band,
      unitId: word.unitId,
      ...(clipUrl(word.audioUrl) ? { audioUrl: clipUrl(word.audioUrl) as string } : {}),
      card: createEmptyCard(now),
    }));
  return [...existing, ...additions].slice(-MAX_CARDS);
}

export interface UnitReviewSeedResult {
  /** Words whose cards this call added (already-carded words are excluded). */
  added: ReviewWordSeed[];
  /** The whole collection after the write, even when nothing changed. */
  cards: LocalReviewCard[];
}

/**
 * Seed a completed unit's words into this browser's review collection.
 *
 * Only a completed unit seeds anything: review belongs to material the learner
 * has actually finished. The unit's words are all added as new cards so none is
 * silently forgotten, but at most `NEW_CARDS_PER_DAY` are released per day —
 * the rest get a due date on the next day with room. Repeating the call is a
 * no-op because cards are keyed by word id, and blocked storage fails closed.
 *
 * `words` is supplied by the caller (the unit page has it from the content
 * loader) so this module stays free of `node:fs` and can run in the browser.
 */
export function seedUnitIntoReview(
  unitId: string,
  words: ReadonlyArray<ReviewWordSeed>,
  storage?: Storage,
  now: Date = new Date(),
): UnitReviewSeedResult {
  const store = storageOf(storage);
  if (!store || unitId.length === 0) return { added: [], cards: [] };
  if (!isUnitComplete(unitId, store)) return { added: [], cards: readLocalReviewCards(store) };

  const existing = readLocalReviewCards(store);
  const known = new Set(existing.map((card) => card.wordId));
  const missing = words.filter((word) => word.id.length > 0 && !known.has(word.id));
  if (missing.length === 0) return { added: [], cards: existing };

  const seeded = seedLocalReviewCards(missing, existing, now);
  const additions = seeded.filter((card) => !known.has(card.wordId));
  if (additions.length === 0) return { added: [], cards: existing };

  // Count the new cards already waiting on each future day, so the daily batch
  // is shared across units rather than doubled when two are completed at once.
  const perDay = new Map<number, number>();
  for (const card of existing) {
    if (card.card.state !== "new") continue;
    const offset = Math.max(
      0,
      Math.floor((card.card.due.getTime() - now.getTime()) / DAY_MS),
    );
    perDay.set(offset, (perDay.get(offset) ?? 0) + 1);
  }

  const dueByWord = new Map<string, Date>();
  let offset = 0;
  for (const card of additions) {
    while ((perDay.get(offset) ?? 0) >= NEW_CARDS_PER_DAY) offset += 1;
    perDay.set(offset, (perDay.get(offset) ?? 0) + 1);
    dueByWord.set(card.wordId, new Date(now.getTime() + offset * DAY_MS));
  }

  const cards = seeded.map((card) => {
    const due = dueByWord.get(card.wordId);
    return due ? { ...card, card: { ...card.card, due } } : card;
  });
  writeLocalReviewCards(cards, store);

  const addedIds = new Set(
    cards.filter((card) => !known.has(card.wordId)).map((card) => card.wordId),
  );
  return { added: missing.filter((word) => addedIds.has(word.id)), cards };
}

/** Grade one card, creating it first if it was never seeded. */
export function gradeLocalReviewCard(
  cards: ReadonlyArray<LocalReviewCard>,
  wordId: string,
  rating: Rating,
  now: Date = new Date(),
): LocalReviewCard[] {
  const index = cards.findIndex((card) => card.wordId === wordId);
  if (index === -1) return [...cards];
  const target = cards[index];
  const next = schedule(target.card, rating, now);
  const updated: LocalReviewCard = { ...target, card: next.card };
  return cards.map((card, position) => (position === index ? updated : card));
}

/** Human-facing interval, e.g. "10 min", "3 days". */
export function formatInterval(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "<1 min";
  const minutes = days * 24 * 60;
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.round(hours)} hr`;
  const wholeDays = Math.round(days);
  return `${wholeDays} ${wholeDays === 1 ? "day" : "days"}`;
}
