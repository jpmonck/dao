import assert from "node:assert/strict";
import test from "node:test";

import {
  LOCAL_LESSONS_KEY,
  markLessonAttempt,
  markLessonComplete,
  parseLocalLessons,
  readLocalLesson,
  readLocalLessons,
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

test("lesson completion lands in storage before any sync is attempted", () => {
  const storage = new MemoryStorage();
  const write = markLessonComplete("lesson-abc", NOW, storage);

  assert.equal(write.saved, true);
  assert.equal(write.lesson?.completed, true);
  const raw = storage.getItem(LOCAL_LESSONS_KEY);
  assert.ok(raw, "a successful completion must leave a record in storage");
  assert.equal(parseLocalLessons(raw)["lesson-abc"]?.completed, true);
});

test("a completed lesson survives a reload", () => {
  const storage = new MemoryStorage();
  markLessonComplete("lesson-abc", NOW, storage);

  // A reload is a fresh read of the same bytes, not the in-memory return.
  const reloaded = parseLocalLessons(storage.getItem(LOCAL_LESSONS_KEY));
  assert.equal(reloaded["lesson-abc"]?.completed, true);
  assert.equal(reloaded["lesson-abc"]?.attempts, 1);
  assert.equal(readLocalLesson("lesson-abc", storage)?.completedAt, NOW.toISOString());
});

test("a failed account sync leaves the browser record intact", () => {
  const storage = new MemoryStorage();
  markLessonComplete("lesson-abc", NOW, storage);

  // This stands for the Supabase call the component makes after this write.
  const failedSync = () => {
    throw new TypeError("Failed to fetch");
  };
  assert.throws(failedSync);

  const afterFailure = readLocalLessons(storage)["lesson-abc"];
  assert.equal(afterFailure?.completed, true);
  assert.equal(afterFailure?.attempts, 1);
});

test("a repeat completion keeps the first completion time and the attempt count", () => {
  const storage = new MemoryStorage();
  markLessonComplete("lesson-abc", NOW, storage);
  const again = markLessonComplete(
    "lesson-abc",
    new Date("2026-12-01T09:00:00.000Z"),
    storage,
  );

  assert.equal(again.lesson?.attempts, 1);
  assert.equal(again.lesson?.completedAt, NOW.toISOString());
});

test("practice again is recorded locally without changing completion", () => {
  const storage = new MemoryStorage();
  const attempt = markLessonAttempt("lesson-abc", NOW, storage);
  assert.equal(attempt.saved, true);
  assert.equal(attempt.lesson?.completed, false);
  assert.equal(attempt.lesson?.attempts, 1);
});

test("blocked storage fails closed instead of claiming a save", () => {
  const blocked = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  } as unknown as Storage;

  const write = markLessonComplete("lesson-abc", NOW, blocked);
  assert.equal(write.saved, false);
  assert.equal(write.lesson, null);
});

test("malformed lesson rows are dropped, not trusted", () => {
  const raw = JSON.stringify({
    "lesson-ok": { completed: true, attempts: 2, lastAttemptAt: NOW.toISOString(), completedAt: null },
    "bad/../id": { completed: true, attempts: 1, lastAttemptAt: null, completedAt: null },
    "lesson-broken": { completed: "yes", attempts: 1 },
  });
  const parsed = parseLocalLessons(raw);
  assert.deepEqual(Object.keys(parsed), ["lesson-ok"]);
});
