/**
 * The device's copy of a signed-in review answer.
 *
 * `dao.review.v1` was the anonymous queue and nothing else: a signed-in
 * learner answered into `hsk_item_progress` over the network, and a refused
 * request rolled the card back and asked them to rate it again. That is a
 * cloud-only progress family wearing an account, and it loses work whenever
 * the account service is slow or paused.
 *
 * This module is the missing half. It mirrors every answer into the browser
 * deck *before* the request is sent, and it merges that deck back into the
 * signed-in queue on load. The server stays the cross-device copy; the browser
 * is the record that cannot be refused.
 *
 * Merge rule: for the same card, the more recently reviewed copy wins. A local
 * answer whose sync failed therefore stays visible with its correct next due
 * date instead of being shadowed by the older server row.
 */

import { recordPracticeAttempt } from "@/lib/drills/local-log";
import {
  gradeLocalReviewCard,
  readLocalReviewCards,
  writeLocalReviewCards,
  type LocalReviewCard,
} from "@/lib/review/local";
import {
  itemKindFor,
  type ReviewItem,
} from "@/lib/review/session";
import { createEmptyCard, type Rating } from "@/lib/spaced-repetition/fsrs";

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function reviewedAt(card: LocalReviewCard): number {
  return card.card.lastReview ? card.card.lastReview.getTime() : 0;
}

/** Build the browser card that mirrors a server-hydrated queue item. */
export function localCardFromReviewItem(
  item: ReviewItem,
  now: Date = new Date(),
): LocalReviewCard {
  const empty = createEmptyCard(now);
  return {
    wordId: item.id,
    hanzi: item.hanzi,
    pinyin: item.pinyin,
    gloss: item.gloss,
    band: item.band,
    unitId: item.unitId ?? "",
    card: {
      due: item.due ? new Date(item.due) : empty.due,
      stability: Math.max(0, finite(item.stability)),
      difficulty: Math.max(0, finite(item.difficulty)),
      elapsedDays: 0,
      scheduledDays: 0,
      reps: Math.max(0, Math.round(finite(item.reps))),
      lapses: Math.max(0, Math.round(finite(item.lapses))),
      state: item.state,
      lastReview: item.lastReview ? new Date(item.lastReview) : null,
    },
  };
}

/** The queue shape for a card that only exists in this browser. */
export function reviewItemFromLocalCard(card: LocalReviewCard): ReviewItem {
  return {
    id: card.wordId,
    kind: itemKindFor({ hanzi: card.hanzi }),
    unitId: card.unitId.length > 0 ? card.unitId : null,
    hanzi: card.hanzi,
    pinyin: card.pinyin,
    gloss: card.gloss,
    band: card.band,
    state: card.card.state,
    due: card.card.due.toISOString(),
    lastReview: card.card.lastReview ? card.card.lastReview.toISOString() : null,
    stability: card.card.stability,
    difficulty: card.card.difficulty,
    reps: card.card.reps,
    lapses: card.card.lapses,
  };
}

/**
 * Put this browser's copies into a signed-in queue.
 *
 * Server items keep their order. A server item is replaced only when the local
 * copy was reviewed more recently, and local cards the server queue does not
 * contain are appended when they are due — both are cases where the browser
 * knows something the server does not. Nothing is removed.
 */
export function mergeDeviceReviewQueue(
  items: ReadonlyArray<ReviewItem>,
  now: Date = new Date(),
  storage?: Storage,
): ReviewItem[] {
  const local = new Map(readLocalReviewCards(storage).map((card) => [card.wordId, card] as const));
  if (local.size === 0) return [...items];

  const seen = new Set<string>();
  const merged = items.map((item) => {
    seen.add(item.id);
    const device = local.get(item.id);
    if (!device) return item;
    const deviceAt = reviewedAt(device);
    const serverAt = item.lastReview ? Date.parse(item.lastReview) : 0;
    return deviceAt > serverAt ? reviewItemFromLocalCard(device) : item;
  });

  for (const [wordId, card] of local) {
    if (seen.has(wordId)) continue;
    if (card.card.due.getTime() > now.getTime()) continue;
    merged.push(reviewItemFromLocalCard(card));
  }

  return merged;
}

export interface DeviceReviewWrite {
  /** False when the local write itself failed; the answer is then not safe. */
  saved: boolean;
  cards: LocalReviewCard[];
}

/**
 * Record one rated card in this browser before the network is asked.
 *
 * The practice log is written too, because a signed-in review is still
 * evidence and the atlas reads the browser, not Supabase. The local card write
 * is the one whose failure matters: if it fails, the caller must keep the old
 * roll-back behaviour rather than claim a save that did not happen.
 */
export function mirrorReviewAnswer(
  item: ReviewItem,
  rating: Rating,
  now: Date = new Date(),
  storage?: Storage,
): DeviceReviewWrite {
  const existing = readLocalReviewCards(storage);
  const index = existing.findIndex((card) => card.wordId === item.id);
  const base =
    index === -1 ? [...existing, localCardFromReviewItem(item, now)] : existing;
  const cards = gradeLocalReviewCard(base, item.id, rating, now);
  const saved = writeLocalReviewCards(cards, storage);
  if (saved) {
    recordPracticeAttempt(
      {
        at: now.toISOString(),
        kind: "review",
        band: item.band,
        // Again is a miss; the other three ratings are successful recalls.
        correct: rating > 1,
      },
      storage,
    );
  }
  return { saved, cards };
}
