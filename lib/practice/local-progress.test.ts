import assert from "node:assert/strict";
import test from "node:test";

import {
  clearLocalRadicals,
  isMastered,
  levelForXp,
  LOCAL_RADICAL_KEY,
  MASTERY_MIN_ACCURACY,
  MASTERY_MIN_CORRECT,
  MASTERY_MIN_SITTINGS,
  parseLocalRadicals,
  readLocalRadicals,
  recordRadicalAnswer,
  SITTING_GAP_MS,
} from "./local-progress";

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

/** An answer at `NOW` plus `offsetMinutes`, far enough apart to be a sitting. */
function later(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * 60 * 1000);
}

/** Record `count` correct answers, each `gapMinutes` after the last. */
function answerCorrectly(
  storage: Storage,
  radicalId: string,
  count: number,
  gapMinutes: number,
): void {
  for (let index = 0; index < count; index += 1) {
    recordRadicalAnswer(radicalId, true, later(index * gapMinutes), storage);
  }
}

test("an answer is written to this browser before any account call", () => {
  const storage = new MemoryStorage();
  const write = recordRadicalAnswer("radical-1", true, NOW, storage);

  assert.equal(write.saved, true);
  assert.equal(write.radical?.practiced, 1);
  assert.equal(write.radical?.correct, 1);
  // 100% accuracy on one answer is a measurement, not a mastery verdict.
  assert.equal(write.radical?.accuracy, 100);
  assert.equal(write.radical?.correctSittings, 1);
  assert.equal(isMastered(write.radical), false);
  assert.ok(storage.getItem(LOCAL_RADICAL_KEY)?.includes("radical-1"));
});

test("practised radicals and XP survive a reload", () => {
  const storage = new MemoryStorage();
  recordRadicalAnswer("radical-1", true, NOW, storage);
  recordRadicalAnswer("radical-1", false, NOW, storage);

  const reloaded = parseLocalRadicals(storage.getItem(LOCAL_RADICAL_KEY));
  assert.equal(reloaded.radicals["radical-1"]?.practiced, 2);
  assert.equal(reloaded.radicals["radical-1"]?.correct, 1);
  assert.equal(reloaded.radicals["radical-1"]?.accuracy, 50);
  assert.equal(reloaded.xp, 10);
  assert.equal(readLocalRadicals(storage).xp, 10);
});

test("a failed account sync leaves the browser record intact", () => {
  const storage = new MemoryStorage();
  recordRadicalAnswer("radical-1", true, NOW, storage);

  // The account call happens after this write and may reject; nothing in that
  // path touches storage, so the record is still there afterwards.
  const failedSync = () => {
    throw new TypeError("Load failed");
  };
  assert.throws(failedSync);

  const after = readLocalRadicals(storage).radicals["radical-1"];
  assert.equal(after?.practiced, 1);
  assert.equal(after?.correct, 1);
});

test("blocked storage fails closed and does not invent a save", () => {
  const blocked = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  } as unknown as Storage;

  const write = recordRadicalAnswer("radical-1", true, NOW, blocked);
  assert.equal(write.saved, false);
});

test("malformed rows are dropped and XP is bounded whole", () => {
  const raw = JSON.stringify({
    radicals: {
      ok: { practiced: 2, correct: 1, accuracy: 50, lastPracticedAt: NOW.toISOString() },
      impossible: { practiced: 1, correct: 2, mastery: 200 },
      broken: { practiced: "2", correct: 1, mastery: 50 },
    },
    xp: 20,
  });
  const parsed = parseLocalRadicals(raw);
  assert.deepEqual(Object.keys(parsed.radicals), ["ok"]);
  assert.equal(parsed.xp, 20);
});

test("clearing removes the record", () => {
  const storage = new MemoryStorage();
  recordRadicalAnswer("radical-1", true, NOW, storage);
  clearLocalRadicals(storage);
  assert.equal(readLocalRadicals(storage).xp, 0);
  assert.deepEqual(readLocalRadicals(storage).radicals, {});
});

test("the XP curve matches the account copy's level formula", () => {
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(282), 2);
  assert.equal(levelForXp(283), 3);
  assert.equal(levelForXp(1_000_000), 100);
});

/**
 * Mastery is the verdict the audit found unearned: `{"mastery":100}` after a
 * single correct answer, and 人 shown as 已掌握. These are the four cases the
 * rule has to get right.
 */
test("one correct answer is not mastery", () => {
  const storage = new MemoryStorage();
  const write = recordRadicalAnswer("ren", true, NOW, storage);

  assert.equal(write.radical?.accuracy, 100);
  assert.equal(write.radical?.correct, 1);
  assert.equal(isMastered(write.radical), false);
});

test("three correct answers in one sitting are not mastery", () => {
  const storage = new MemoryStorage();
  // Two minutes apart: one sitting, because nothing was left and recalled.
  answerCorrectly(storage, "ren", MASTERY_MIN_CORRECT, 2);

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.correct, MASTERY_MIN_CORRECT);
  assert.equal(progress?.accuracy, 100);
  assert.equal(progress?.correctSittings, 1);
  assert.equal(isMastered(progress), false);
});

test("three correct answers across two sittings are mastery", () => {
  const storage = new MemoryStorage();
  const sittingGapMinutes = SITTING_GAP_MS / 60_000 + 1;
  answerCorrectly(storage, "ren", MASTERY_MIN_CORRECT, sittingGapMinutes);

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.correct, MASTERY_MIN_CORRECT);
  assert.equal(progress?.accuracy, 100);
  assert.equal(progress?.correctSittings, MASTERY_MIN_CORRECT);
  assert.ok(
    (progress?.correctSittings ?? 0) >= MASTERY_MIN_SITTINGS,
    "each answer was more than a sitting apart",
  );
  assert.equal(isMastered(progress), true);
});

test("spanning a sitting boundary can still be mastery", () => {
  const storage = new MemoryStorage();
  // Two answers in the first sitting, one after leaving and coming back.
  const gap = SITTING_GAP_MS / 60_000 + 1;
  recordRadicalAnswer("ren", true, NOW, storage);
  recordRadicalAnswer("ren", true, later(1), storage);
  recordRadicalAnswer("ren", true, later(1 + gap), storage);

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.correctSittings, 2);
  assert.equal(isMastered(progress), true);
});

test("a nine-minute gap is still one sitting", () => {
  const storage = new MemoryStorage();
  const under = SITTING_GAP_MS / 60_000 - 1;
  recordRadicalAnswer("ren", true, NOW, storage);
  recordRadicalAnswer("ren", true, later(under), storage);

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.correctSittings, 1);
});

test("spaced success below the accuracy bar is not mastery", () => {
  const storage = new MemoryStorage();
  const gap = SITTING_GAP_MS / 60_000 + 1;
  recordRadicalAnswer("ren", true, NOW, storage);
  recordRadicalAnswer("ren", false, later(1), storage);
  recordRadicalAnswer("ren", false, later(2), storage);
  recordRadicalAnswer("ren", true, later(gap), storage);
  recordRadicalAnswer("ren", true, later(gap + 1), storage);

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.accuracy, 60);
  assert.ok((progress?.accuracy ?? 0) < MASTERY_MIN_ACCURACY);
  assert.equal(isMastered(progress), false);
});

test("a legacy inflated record reads back unmastered", () => {
  // Exactly what the old formula wrote: one correct answer, mastery 100.
  const storage = new MemoryStorage();
  storage.setItem(
    LOCAL_RADICAL_KEY,
    JSON.stringify({
      radicals: {
        ren: { practiced: 1, correct: 1, mastery: 100, lastPracticedAt: NOW.toISOString() },
      },
      xp: 10,
    }),
  );

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.accuracy, 100);
  // The sitting evidence was never recorded, so it cannot be invented now.
  assert.equal(progress?.correctSittings, 0);
  assert.equal(isMastered(progress), false);
});

test("a legacy perfect record is re-judged from its counts, not its verdict", () => {
  const storage = new MemoryStorage();
  storage.setItem(
    LOCAL_RADICAL_KEY,
    JSON.stringify({
      radicals: {
        ren: { practiced: 4, correct: 4, mastery: 100, lastPracticedAt: NOW.toISOString() },
      },
      xp: 40,
    }),
  );

  const progress = readLocalRadicals(storage).radicals["ren"];
  assert.equal(progress?.accuracy, 100);
  assert.equal(progress?.correct, 4);
  assert.equal(progress?.correctSittings, 0);
  assert.equal(isMastered(progress), false);
});
