import assert from "node:assert/strict";
import test from "node:test";

import { LOCAL_REVIEW_KEY, readLocalReviewCards } from "@/lib/review/local";
import type { ReviewItem } from "@/lib/review/session";
import {
  localCardFromReviewItem,
  mergeDeviceReviewQueue,
  mirrorReviewAnswer,
} from "./device";

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

const NOW = new Date("2026-11-30T10:00:00.000Z");

function item(overrides: Partial<ReviewItem> = {}): ReviewItem {
  return {
    id: "hsk1-w001",
    kind: "word",
    unitId: "hsk1-u001",
    hanzi: "你好",
    pinyin: "nǐ hǎo",
    gloss: "hello",
    band: 1,
    state: "review",
    due: NOW.toISOString(),
    lastReview: "2026-11-01T10:00:00.000Z",
    stability: 4,
    difficulty: 5,
    reps: 3,
    lapses: 0,
    ...overrides,
  };
}

test("a signed-in answer is written to this browser before the request", () => {
  const storage = new MemoryStorage();
  const write = mirrorReviewAnswer(item(), 3, NOW, storage);

  assert.equal(write.saved, true);
  assert.ok(storage.getItem(LOCAL_REVIEW_KEY), "the card must be in dao.review.v1");
  const cards = readLocalReviewCards(storage);
  assert.equal(cards.length, 1);
  assert.equal(cards[0]?.wordId, "hsk1-w001");
  assert.equal(cards[0]?.card.lastReview?.toISOString(), NOW.toISOString());
});

test("the answer survives a reload even when the account call fails", () => {
  const storage = new MemoryStorage();
  mirrorReviewAnswer(item(), 3, NOW, storage);

  // The POST is never made here: this is the refused-request case.
  const reloaded = readLocalReviewCards(storage);
  assert.equal(reloaded.length, 1);
  assert.ok(
    (reloaded[0]?.card.due.getTime() ?? 0) > NOW.getTime(),
    "grading must move the card's due date forward, not merely note that it was rated",
  );
});

test("a local answer newer than the server row wins the merge", () => {
  const storage = new MemoryStorage();
  mirrorReviewAnswer(item(), 3, NOW, storage);

  const merged = mergeDeviceReviewQueue([item()], NOW, storage);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.lastReview, NOW.toISOString());
});

test("an older local copy never overrides a newer server row", () => {
  const storage = new MemoryStorage();
  const stale = localCardFromReviewItem(
    item({ lastReview: "2026-10-01T10:00:00.000Z" }),
    NOW,
  );
  storage.setItem(LOCAL_REVIEW_KEY, JSON.stringify([
    {
      wordId: stale.wordId,
      hanzi: stale.hanzi,
      pinyin: stale.pinyin,
      gloss: stale.gloss,
      band: stale.band,
      unitId: stale.unitId,
      due: stale.card.due.toISOString(),
      stability: stale.card.stability,
      difficulty: stale.card.difficulty,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: stale.card.reps,
      lapses: stale.card.lapses,
      state: stale.card.state,
      lastReview: stale.card.lastReview?.toISOString() ?? null,
    },
  ]));

  const merged = mergeDeviceReviewQueue([item()], NOW, storage);
  assert.equal(merged[0]?.lastReview, "2026-11-01T10:00:00.000Z");
});

test("a due card that only exists in this browser is not dropped from a signed-in queue", () => {
  const storage = new MemoryStorage();
  mirrorReviewAnswer(item(), 1, NOW, storage);

  // "Again" brings the card back within minutes; move the clock past that.
  const later = new Date(NOW.getTime() + 60 * 60 * 1000);
  const merged = mergeDeviceReviewQueue([], later, storage);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.id, "hsk1-w001");
});

test("blocked storage fails closed, so the caller can roll the card back", () => {
  const blocked = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  } as unknown as Storage;

  const write = mirrorReviewAnswer(item(), 3, NOW, blocked);
  assert.equal(write.saved, false);
  // The in-memory copy may still be graded; the flag is what the caller trusts.
  assert.equal(write.cards.length, 1);
});
