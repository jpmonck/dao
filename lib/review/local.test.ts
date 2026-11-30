import assert from "node:assert/strict";
import test from "node:test";

import { getWordsForUnit } from "@/lib/content/load";
import {
  isUnitComplete,
  markUnitComplete,
  onUnitCompleted,
} from "@/lib/hsk/local-progress";
import {
  clearLocalReviewCards,
  dueLocalReviewCards,
  formatInterval,
  gradeLocalReviewCard,
  LOCAL_REVIEW_KEY,
  NEW_CARDS_PER_DAY,
  nextLocalReviewDue,
  parseLocalReviewCards,
  readLocalReviewCards,
  seedLocalReviewCards,
  seedUnitIntoReview,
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

// ---------------------------------------------------------------------------
// Lesson completion seeds review
// ---------------------------------------------------------------------------

const UNIT_ID = "hsk1-u001";

function realWords(unitId = UNIT_ID): ReviewWordSeed[] {
  return getWordsForUnit(unitId).map((word) => ({
    id: word.id,
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    gloss: word.meanings[0] ?? "",
    band: word.band,
    unitId: word.unitId,
  }));
}

/** The unit page's handoff, reproduced without React. */
function completeWithReview(
  unitId: string,
  words: ReviewWordSeed[],
  storage: Storage,
  now: Date,
): void {
  const unsubscribe = onUnitCompleted((completedUnitId) => {
    if (completedUnitId === unitId) seedUnitIntoReview(unitId, words, storage, now);
  });
  try {
    markUnitComplete(unitId, storage);
  } finally {
    unsubscribe();
  }
}

test("completing a unit seeds its words, one day's batch at a time", () => {
  const storage = new MemoryStorage();
  const words = realWords();
  assert.ok(words.length > NEW_CARDS_PER_DAY, "unit 1 should need more than one batch");

  // Merely holding the words is not completion: nothing is seeded yet.
  assert.equal(seedUnitIntoReview(UNIT_ID, words, storage, NOW).added.length, 0);
  assert.equal(isUnitComplete(UNIT_ID, storage), false);

  completeWithReview(UNIT_ID, words, storage, NOW);
  assert.equal(isUnitComplete(UNIT_ID, storage), true);

  const seeded = readLocalReviewCards(storage);
  assert.equal(seeded.length, words.length, "every word becomes a card");
  assert.equal(seeded[0].unitId, UNIT_ID);
  assert.equal(seeded[0].card.state, "new");
  assert.equal(
    dueLocalReviewCards(seeded, NOW).length,
    NEW_CARDS_PER_DAY,
    "only one day's new cards are due immediately",
  );

  const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
  assert.equal(
    dueLocalReviewCards(seeded, tomorrow).length,
    words.length,
    "the rest are released the next day, not dropped",
  );
});

test("completing the same unit twice adds no duplicate cards", () => {
  const storage = new MemoryStorage();
  const words = realWords();
  completeWithReview(UNIT_ID, words, storage, NOW);
  const first = readLocalReviewCards(storage);

  // A second completion (the button after the player, or a reload) is a no-op.
  completeWithReview(UNIT_ID, words, storage, NOW);
  const second = readLocalReviewCards(storage);
  assert.equal(second.length, first.length);
  assert.deepEqual(
    second.map((card) => card.wordId),
    first.map((card) => card.wordId),
  );
});

test("a partly carded unit adds only the words that are missing", () => {
  const storage = new MemoryStorage();
  const words = realWords();
  const preexisting = words.slice(0, 3);
  writeLocalReviewCards(seedLocalReviewCards(preexisting, [], NOW), storage);

  markUnitComplete(UNIT_ID, storage);
  const result = seedUnitIntoReview(UNIT_ID, words, storage, NOW);

  assert.equal(result.added.length, words.length - 3);
  assert.deepEqual(
    result.cards.map((card) => card.wordId).sort(),
    words.map((word) => word.id).sort(),
  );
});

test("completion announces itself once, which is the review handoff", () => {
  const storage = new MemoryStorage();
  const heard: string[] = [];
  const unsubscribe = onUnitCompleted((unitId) => heard.push(unitId));
  try {
    markUnitComplete(UNIT_ID, storage);
    markUnitComplete(UNIT_ID, storage);
  } finally {
    unsubscribe();
  }
  assert.deepEqual(heard, [UNIT_ID]);

  // A completion that could not be saved is not announced.
  let saved = false;
  const blocked = {
    getItem: () => null,
    setItem() {
      throw new Error("blocked");
    },
    removeItem: () => undefined,
    clear: () => undefined,
    key: () => null,
    get length() {
      return 0;
    },
  } as Storage;
  const unsubBlocked = onUnitCompleted(() => {
    saved = true;
  });
  try {
    markUnitComplete(UNIT_ID, blocked);
  } finally {
    unsubBlocked();
  }
  assert.equal(saved, false);
});

test("seeding fails closed on missing ids, corrupt storage and blocked writes", () => {
  const words = realWords();
  const storage = new MemoryStorage();
  markUnitComplete(UNIT_ID, storage);

  assert.deepEqual(seedUnitIntoReview("", words, storage, NOW).added, []);
  assert.deepEqual(seedUnitIntoReview("hsk1-u999", words, storage, NOW).added, []);

  storage.setItem(LOCAL_REVIEW_KEY, "{not json");
  const recovered = seedUnitIntoReview(UNIT_ID, words, storage, NOW);
  assert.equal(recovered.added.length, words.length, "corrupt cards are replaced, not fatal");

  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
    removeItem() {
      throw new Error("blocked");
    },
  } as unknown as Storage;
  assert.doesNotThrow(() => seedUnitIntoReview(UNIT_ID, words, blocked, NOW));
  assert.deepEqual(seedUnitIntoReview(UNIT_ID, words, blocked, NOW).added, []);
});
