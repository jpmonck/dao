/**
 * Review session orchestration — pure helpers shared by the review API routes,
 * the `/review` server page and the client components.
 *
 * This module is deliberately free of React, `node:fs` and network access so it
 * can run on the server (queue assembly) and in the browser (interval previews).
 * Scheduling itself lives in `lib/spaced-repetition` (FSRS v5); persistence
 * shape mirrors `public.hsk_item_progress`.
 */

import {
  createEmptyCard,
  nextInterval,
  schedule,
  type CardState,
  type FsrsCard,
  type IntervalPreview,
  type Rating,
} from "@/lib/spaced-repetition";

/** Seconds assumed for one card when estimating session length. */
export const SECONDS_PER_CARD = 12;

const MINUTES_PER_DAY = 1_440;
const DEFAULT_QUEUE_LIMIT = 40;
const DEFAULT_SEED = 1;
const NEW_CARD_SHARE = 0.2;

export type ReviewItemKind = "word" | "character";

/** Columns selected from `hsk_item_progress` everywhere in this feature. */
export const PROGRESS_COLUMNS =
  "user_id,item_kind,item_id,stability,difficulty,reps,lapses,last_review,due,state";

/** Row shape of `public.hsk_item_progress` used by the review feature. */
export interface ProgressRow {
  user_id: string;
  item_kind: string;
  item_id: string;
  stability: number | null;
  difficulty: number | null;
  reps: number | null;
  lapses: number | null;
  last_review: string | null;
  due: string | null;
  state: string;
}

export interface ProgressMeta {
  userId: string;
  itemKind: string;
  itemId: string;
}

/** Content needed to render a review prompt, independent of the data source. */
export interface ReviewContent {
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  unitId: string | null;
}

/** A hydrated card in the review queue. Safe to serialise to JSON. */
export interface ReviewItem {
  id: string;
  kind: ReviewItemKind;
  unitId: string | null;
  hanzi: string;
  pinyin: string;
  gloss: string;
  band: number;
  state: CardState;
  due: string | null;
  lastReview: string | null;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
}

export interface QueueSummary {
  total: number;
  counts: Record<CardState, number>;
  estimatedMinutes: number;
}

export interface BuildQueueParams<T extends QueueCandidate> {
  /** Review cards that are already due, ordered by due date. */
  due: T[];
  /** Cards that have never been reviewed. */
  fresh: T[];
  limit: number;
  /** Seed for the deterministic shuffle. */
  seed?: number;
}

export interface QueueCandidate {
  id: string;
  unitId: string | null;
  kind?: string;
}

export interface ApplyRatingResult {
  /** Upsert-ready row for `hsk_item_progress`. */
  row: ProgressRow;
  card: FsrsCard;
  intervalDays: number;
  retrievability: number;
  /** The outcome of all four ratings for the card *before* this review. */
  preview: Record<Rating, IntervalPreview>;
}

// ---------------------------------------------------------------------------
// Conversion between the DB row and the scheduler card
// ---------------------------------------------------------------------------

function toNumber(value: number | null | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toCount(value: number | null | undefined): number {
  return Math.max(0, Math.floor(toNumber(value)));
}

function toCardState(value: string | null | undefined): CardState {
  return value === "learning" || value === "review" || value === "relearning"
    ? value
    : "new";
}

function parseDate(value: string | null | undefined): Date | null {
  if (typeof value !== "string" || value.length === 0) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Characters are reviewed as single-hanzi items; everything else is a word.
 * The unit of review is still the syllabus row (its id), not the glyph.
 */
export function itemKindFor(word: { hanzi: string }): ReviewItemKind {
  return Array.from(word.hanzi).length === 1 ? "character" : "word";
}

/** Map a persisted progress row onto a scheduler card. */
export function toFsrsCard(
  row: ProgressRow,
  now: Date = new Date(),
): FsrsCard {
  const empty = createEmptyCard(now);
  return {
    due: parseDate(row.due) ?? empty.due,
    stability: Math.max(0, toNumber(row.stability)),
    difficulty: Math.max(0, toNumber(row.difficulty)),
    elapsedDays: 0,
    scheduledDays: 0,
    reps: toCount(row.reps),
    lapses: toCount(row.lapses),
    state: toCardState(row.state),
    lastReview: parseDate(row.last_review),
  };
}

/** Map a scheduler card back onto an `hsk_item_progress` row. */
export function toProgressRow(
  card: FsrsCard,
  meta: ProgressMeta,
): ProgressRow {
  return {
    user_id: meta.userId,
    item_kind: meta.itemKind,
    item_id: meta.itemId,
    stability: card.stability,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    last_review: card.lastReview ? card.lastReview.toISOString() : null,
    due: card.due.toISOString(),
    state: card.state,
  };
}

/** Rebuild a scheduler card from a queued item (used for interval previews). */
export function reviewItemToCard(
  item: ReviewItem,
  now: Date = new Date(),
): FsrsCard {
  const empty = createEmptyCard(now);
  return {
    due: parseDate(item.due) ?? empty.due,
    stability: Math.max(0, toNumber(item.stability)),
    difficulty: Math.max(0, toNumber(item.difficulty)),
    elapsedDays: 0,
    scheduledDays: 0,
    reps: toCount(item.reps),
    lapses: toCount(item.lapses),
    state: toCardState(item.state),
    lastReview: parseDate(item.lastReview),
  };
}

/**
 * Rows created for a learner who has no review history yet. They are written as
 * `new` cards that are due immediately, so the first session works without a
 * separate onboarding step.
 */
export function buildSeedRows(
  userId: string,
  items: Array<{ itemId: string; kind: ReviewItemKind }>,
  now: Date = new Date(),
): ProgressRow[] {
  const due = now.toISOString();
  return items.map(({ itemId, kind }) => ({
    user_id: userId,
    item_kind: kind,
    item_id: itemId,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    last_review: null,
    due,
    state: "new",
  }));
}

// ---------------------------------------------------------------------------
// Queue construction
// ---------------------------------------------------------------------------

/** Small deterministic PRNG (mulberry32). Same seed, same order. */
function seededUnit(seed: number): () => number {
  let state = Math.floor(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function seededShuffle<T>(items: T[], seed: number): T[] {
  const random = seededUnit(seed);
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function queueKey(item: QueueCandidate): string {
  return `${item.kind ?? ""}:${item.id}`;
}

function sameUnit(a: QueueCandidate, b: QueueCandidate): boolean {
  return a.unitId !== null && a.unitId === b.unitId;
}

/**
 * Spread new cards between due cards so the first card is always a due card.
 * New cards are placed at evenly spaced slots rather than in one block.
 */
function interleave<T extends QueueCandidate>(due: T[], fresh: T[]): T[] {
  if (fresh.length === 0) return due.slice();
  if (due.length === 0) return fresh.slice();

  const total = due.length + fresh.length;
  const slots = new Set<number>();
  for (let k = 1; k <= fresh.length; k += 1) {
    const slot = Math.round((k * total) / (fresh.length + 1));
    slots.add(Math.min(total - 1, Math.max(1, slot)));
  }

  const out: T[] = [];
  let dueIndex = 0;
  let freshIndex = 0;
  for (let slot = 0; slot < total; slot += 1) {
    if (slots.has(slot) && freshIndex < fresh.length) {
      out.push(fresh[freshIndex]);
      freshIndex += 1;
    } else if (dueIndex < due.length) {
      out.push(due[dueIndex]);
      dueIndex += 1;
    } else if (freshIndex < fresh.length) {
      out.push(fresh[freshIndex]);
      freshIndex += 1;
    }
  }
  return out;
}

/** Move a card forward when it would otherwise repeat the previous unit. */
function avoidAdjacentUnits<T extends QueueCandidate>(items: T[]): T[] {
  const out = items.slice();
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 1; i < out.length; i += 1) {
      if (!sameUnit(out[i - 1], out[i])) continue;
      let swapIndex = -1;
      for (let k = i + 1; k < out.length; k += 1) {
        if (!sameUnit(out[i - 1], out[k])) {
          swapIndex = k;
          break;
        }
      }
      if (swapIndex === -1) continue;
      const moved = out[i];
      out[i] = out[swapIndex];
      out[swapIndex] = moved;
    }
  }
  return out;
}

/**
 * Merge due and new cards into one queue.
 *
 * - Due cards come first and keep their due order.
 * - New cards are capped at 20% of the queue (at least one when the queue has
 *   room). The remainder is always due work, so the queue cannot turn into a
 *   cram session of unseen items.
 * - The same unit never appears twice in a row when another unit is available.
 * - Ordering is deterministic for a given `seed`.
 */
export function buildQueue<T extends QueueCandidate>(
  params: BuildQueueParams<T>,
): T[] {
  const limit = Math.max(0, Math.floor(params.limit));
  if (limit === 0) return [];
  const rawSeed = params.seed ?? DEFAULT_SEED;
  const seed = Number.isFinite(rawSeed) ? Math.floor(rawSeed) : DEFAULT_SEED;

  const seen = new Set<string>();
  const takeUnique = (items: T[]): T[] => {
    const out: T[] = [];
    for (const item of items) {
      const key = queueKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out;
  };

  const due = takeUnique(params.due).slice(0, limit);
  const remaining = limit - due.length;
  const newCap = Math.max(1, Math.floor(limit * NEW_CARD_SHARE));
  const fresh = takeUnique(seededShuffle(params.fresh, seed)).slice(
    0,
    Math.min(remaining, newCap),
  );

  return avoidAdjacentUnits(interleave(due, fresh));
}

/** Counts by card state plus a rough session length (12 seconds per card). */
export function summariseQueue(
  items: Array<Pick<ReviewItem, "state">>,
): QueueSummary {
  const counts: Record<CardState, number> = {
    new: 0,
    learning: 0,
    review: 0,
    relearning: 0,
  };
  for (const item of items) {
    counts[toCardState(item.state)] += 1;
  }
  const total = items.length;
  return {
    total,
    counts,
    estimatedMinutes:
      total === 0
        ? 0
        : Math.max(1, Math.round((total * SECONDS_PER_CARD) / 60)),
  };
}

export interface AssembleQueueParams {
  rows: ProgressRow[];
  resolve: (row: ProgressRow) => ReviewContent | null;
  limit?: number;
  seed?: number;
}

/**
 * Shared queue assembler used by the API route and the server page: hydrate
 * rows with content, split reviewed from never-seen cards, then build.
 */
export function assembleReviewQueue(
  params: AssembleQueueParams,
): { items: ReviewItem[]; summary: QueueSummary } {
  const limit = params.limit ?? DEFAULT_QUEUE_LIMIT;
  const seed = params.seed ?? DEFAULT_SEED;
  const dueItems: ReviewItem[] = [];
  const freshItems: ReviewItem[] = [];

  for (const row of params.rows) {
    const item = hydrateReviewItem(row, params.resolve(row));
    if (!item) continue;
    if (item.state === "new") freshItems.push(item);
    else dueItems.push(item);
  }

  const items = buildQueue({
    due: dueItems,
    fresh: freshItems,
    limit,
    seed,
  });

  return { items, summary: summariseQueue(items) };
}

export function hydrateReviewItem(
  row: ProgressRow,
  content: ReviewContent | null,
): ReviewItem | null {
  if (!content) return null;
  return {
    id: row.item_id,
    kind: row.item_kind === "character" ? "character" : "word",
    unitId: content.unitId,
    hanzi: content.hanzi,
    pinyin: content.pinyin,
    gloss: content.gloss,
    band: content.band,
    state: toCardState(row.state),
    due: row.due ?? null,
    lastReview: row.last_review ?? null,
    stability: Math.max(0, toNumber(row.stability)),
    difficulty: Math.max(0, toNumber(row.difficulty)),
    reps: toCount(row.reps),
    lapses: toCount(row.lapses),
  };
}

// ---------------------------------------------------------------------------
// Answering
// ---------------------------------------------------------------------------

/**
 * Apply a rating to a persisted row.
 *
 * Only the row's scheduling fields are read; anything else supplied by a client
 * (stability, difficulty, due, reps ...) is ignored by design.
 */
export function applyRating(
  row: ProgressRow,
  rating: Rating,
  now: Date = new Date(),
): ApplyRatingResult {
  const card = toFsrsCard(row, now);
  const preview = nextInterval(card, now);
  const result = schedule(card, rating, now);
  return {
    row: toProgressRow(result.card, {
      userId: row.user_id,
      itemKind: row.item_kind,
      itemId: row.item_id,
    }),
    card: result.card,
    intervalDays: result.intervalDays,
    retrievability: result.retrievability,
    preview,
  };
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

/** Human interval for rating buttons: "1 min", "10 min", "3 d", "2 mo". */
export function formatInterval(intervalDays: number): string {
  if (!Number.isFinite(intervalDays) || intervalDays <= 0) return "now";
  const minutes = Math.max(1, Math.round(intervalDays * MINUTES_PER_DAY));
  if (intervalDays < 1) return `${minutes} min`;
  const days = Math.round(intervalDays);
  if (days < 30) return `${days} d`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} mo`;
  const years = Math.round(days / 365);
  return `${years} y`;
}
