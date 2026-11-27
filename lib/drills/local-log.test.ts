import assert from "node:assert/strict";
import test from "node:test";

import {
  clearPracticeLog,
  MIN_TONE_ATTEMPTS,
  parsePracticeLog,
  PRACTICE_LOG_KEY,
  readPracticeLog,
  recordPracticeAttempt,
  toneAccuracy,
  weakTones,
  type PracticeAttempt,
} from "./local-log";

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

function attempt(overrides: Partial<PracticeAttempt> = {}): PracticeAttempt {
  return {
    at: "2026-11-27T10:00:00.000Z",
    kind: "tone",
    band: 2,
    correct: false,
    tones: [3],
    ...overrides,
  };
}

test("attempts round-trip and malformed entries are dropped", () => {
  const storage = new MemoryStorage();
  const stored = recordPracticeAttempt(attempt(), storage);
  assert.equal(stored.length, 1);
  assert.deepEqual(readPracticeLog(storage), [attempt()]);

  // Hand-edited garbage: valid rows survive, junk does not.
  storage.setItem(
    PRACTICE_LOG_KEY,
    JSON.stringify([
      { at: "2026-11-27T10:00:00.000Z", kind: "tone", band: 1, correct: true, tones: [2] },
      { kind: "tone", band: 9, correct: true },
      { at: "nope", kind: "tone", band: 1, correct: true },
      "junk",
    ]),
  );
  const parsed = readPracticeLog(storage);
  assert.equal(parsed.length, 1);
  assert.deepEqual(parsed[0].tones, [2]);

  clearPracticeLog(storage);
  assert.deepEqual(readPracticeLog(storage), []);
});

test("record refuses invalid attempts instead of storing them", () => {
  const storage = new MemoryStorage();
  recordPracticeAttempt(attempt({ band: 0 }), storage);
  recordPracticeAttempt(attempt({ band: 7.5 }), storage);
  recordPracticeAttempt(attempt({ at: "yesterday" }), storage);
  assert.equal(readPracticeLog(storage).length, 0);
});

test("the log is capped and keeps the newest attempts", () => {
  const storage = new MemoryStorage();
  for (let i = 0; i < 520; i += 1) {
    recordPracticeAttempt(
      attempt({
        at: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
        correct: i % 2 === 0,
      }),
      storage,
    );
  }
  const log = readPracticeLog(storage);
  assert.equal(log.length, 500);
  // The newest attempt is the one with the highest second count.
  assert.equal(log[log.length - 1].at, new Date(Date.UTC(2026, 0, 1, 0, 0, 519)).toISOString());
});

test("tone accuracy counts every syllable of a sequence", () => {
  const log = [
    attempt({ correct: false, tones: [3, 3] }),
    attempt({ correct: true, tones: [3, 4] }),
    attempt({ correct: true, tones: [4] }),
  ];
  const rows = toneAccuracy(log);
  const three = rows.find((row) => row.tone === 3);
  const four = rows.find((row) => row.tone === 4);
  assert.ok(three && four);
  assert.equal(three.attempts, 3);
  assert.equal(three.correct, 1);
  assert.ok(Math.abs(three.missRate - 2 / 3) < 1e-9);
  assert.equal(four.attempts, 2);
  assert.equal(four.correct, 2);
});

test("only well-evidenced, genuinely weak tones are recommended", () => {
  const strong = Array.from({ length: MIN_TONE_ATTEMPTS * 2 }, () =>
    attempt({ correct: false, tones: [2] }),
  );
  const oneMiss = [attempt({ correct: false, tones: [4] })];
  const untried = Array.from({ length: MIN_TONE_ATTEMPTS }, () =>
    attempt({ correct: true, tones: [1] }),
  );

  assert.deepEqual(weakTones([...strong, ...oneMiss, ...untried]), [2]);

  // Under the evidence threshold nothing is called a weakness.
  assert.deepEqual(weakTones(strong.slice(0, MIN_TONE_ATTEMPTS - 1)), []);

  // Limit is respected and order is strongest first.
  assert.deepEqual(weakTones([...strong, ...oneMiss], 1), [2]);
});

test("parsePracticeLog tolerates a missing or non-array payload", () => {
  assert.deepEqual(parsePracticeLog(null), []);
  assert.deepEqual(parsePracticeLog(""), []);
  assert.deepEqual(parsePracticeLog("{}"), []);
  assert.deepEqual(parsePracticeLog("null"), []);
});
