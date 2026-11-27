import assert from "node:assert/strict";
import test from "node:test";

import {
  clearLocalReviewCards,
  dueLocalReviewCards,
  formatInterval,
  gradeLocalReviewCard,
  LOCAL_REVIEW_KEY,
  nextLocalReviewDue,
  parseLocalReviewCards,
  readLocalReviewCards,
  seedLocalReviewCards,
  writeLocalReviewCards,
  type ReviewWordSeed,
} from "./local";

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

const NOW = new Date("2026-11-27T10:00:00.000Z");

function word(id: string, hanzi = "东"): ReviewWordSeed {
  return {
    id,
    hanzi,
    pinyin: "dōng",
    gloss: "east",
    band: 1,
    unitId: "hsk1-u001",
  };
}

test("parseLocalReviewCards drops malformed records", () => {
  assert.deepEqual(parseLocalReviewCards(null), []);
  assert.deepEqual(parseLocalReviewCards("not json"), []);
  assert.deepEqual(parseLocalReviewCards("{}"), []);
  const cards = parseLocalReviewCards(
    JSON.stringify([{ wordId: "w1" }, { wordId: "w2", hanzi: "东" }]),
  );
  assert.equal(cards.length, 0);
});

test("seedLocalReviewCards only adds new words and keeps snapshots", () => {
  const first = seedLocalReviewCards([word("w1"), word("w2")], [], NOW);
  assert.equal(first.length, 2);
  assert.equal(first[0].hanzi, "东");
  assert.equal(first[0].card.due.getTime(), NOW.getTime());

  const second = seedLocalReviewCards([word("w2"), word("w3", "西")], first, NOW);
  assert.equal(second.length, 3);
  assert.deepEqual(second.map((card) => card.wordId), ["w1", "w2", "w3"]);
});

test("dueLocalReviewCards returns only due cards, oldest first", () => {
  const cards = seedLocalReviewCards([word("w1"), word("w2")], [], NOW);
  const later = new Date(NOW.getTime() + 60 * 60 * 1000);
  const updated = gradeLocalReviewCard(cards, "w2", 4, later);
  const due = dueLocalReviewCards(updated, NOW);
  assert.deepEqual(due.map((card) => card.wordId), ["w1"]);
  assert.equal(nextLocalReviewDue(updated)?.getTime(), NOW.getTime());
});

test("grading moves the due date forward and increments reps", () => {
  const cards = seedLocalReviewCards([word("w1")], [], NOW);
  const graded = gradeLocalReviewCard(cards, "w1", 3, NOW);
  const card = graded[0].card;
  assert.ok(card.due.getTime() > NOW.getTime(), "expected a future due date");
  assert.equal(card.reps, 1);
  assert.equal(cards[0].card.reps, 0, "input collection must not be mutated");
});

test("cards round-trip through storage and clear", () => {
  const storage = new MemoryStorage();
  const cards = seedLocalReviewCards([word("w1"), word("w2")], [], NOW);
  writeLocalReviewCards(cards, storage);
  assert.ok(storage.getItem(LOCAL_REVIEW_KEY));
  const read = readLocalReviewCards(storage);
  assert.deepEqual(read.map((card) => card.wordId), ["w1", "w2"]);
  assert.equal(read[0].card.due.toISOString(), NOW.toISOString());

  clearLocalReviewCards(storage);
  assert.deepEqual(readLocalReviewCards(storage), []);
});

test("a blocked storage read fails closed", () => {
  const broken = {
    getItem() {
      throw new Error("blocked");
    },
  } as unknown as Storage;
  assert.deepEqual(readLocalReviewCards(broken), []);
});

test("formatInterval is readable at every scale", () => {
  assert.equal(formatInterval(0), "<1 min");
  assert.equal(formatInterval(10 / (24 * 60)), "10 min");
  assert.equal(formatInterval(0.5), "12 hr");
  assert.equal(formatInterval(1), "1 day");
  assert.equal(formatInterval(6), "6 days");
});
