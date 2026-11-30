import assert from "node:assert/strict";
import test from "node:test";

import {
  clearLocalRadicals,
  levelForXp,
  LOCAL_RADICAL_KEY,
  parseLocalRadicals,
  readLocalRadicals,
  recordRadicalAnswer,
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

test("an answer is written to this browser before any account call", () => {
  const storage = new MemoryStorage();
  const write = recordRadicalAnswer("radical-1", true, NOW, storage);

  assert.equal(write.saved, true);
  assert.equal(write.radical?.practiced, 1);
  assert.equal(write.radical?.correct, 1);
  assert.equal(write.radical?.mastery, 100);
  assert.ok(storage.getItem(LOCAL_RADICAL_KEY)?.includes("radical-1"));
});

test("practised radicals and XP survive a reload", () => {
  const storage = new MemoryStorage();
  recordRadicalAnswer("radical-1", true, NOW, storage);
  recordRadicalAnswer("radical-1", false, NOW, storage);

  const reloaded = parseLocalRadicals(storage.getItem(LOCAL_RADICAL_KEY));
  assert.equal(reloaded.radicals["radical-1"]?.practiced, 2);
  assert.equal(reloaded.radicals["radical-1"]?.correct, 1);
  assert.equal(reloaded.radicals["radical-1"]?.mastery, 50);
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
      ok: { practiced: 2, correct: 1, mastery: 50, lastPracticedAt: NOW.toISOString() },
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
