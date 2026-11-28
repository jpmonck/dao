import assert from "node:assert/strict";
import test from "node:test";

import {
  CHAR_DECOMPOSE_ITEMS,
  CHAR_READ_ITEMS,
  clearPracticeLog,
  MIN_TONE_ATTEMPTS,
  parsePracticeLog,
  PRACTICE_LOG_KEY,
  readPracticeLog,
  recordPracticeAttempt,
  scriptProgress,
  toneAccuracy,
  vocabEstimate,
  vocabItemsForHalfWidth,
  vocabPoint,
  VOCAB_MIN_ITEMS,
  VOCAB_PASS,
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

test("a hanzi is a usable exercise id", () => {
  const storage = new MemoryStorage();
  const log = recordPracticeAttempt(
    {
      at: "2026-11-28T09:00:00.000Z",
      kind: "script",
      band: 1,
      correct: true,
      point: "char.read",
      exerciseId: "的",
    },
    storage,
  );
  assert.equal(log.length, 1);
  assert.equal(log[0].exerciseId, "的");
});

test("character progress counts distinct characters, latest answer wins", () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour)).toISOString();
  const log: PracticeAttempt[] = [
    { at: at(0), kind: "script", band: 1, correct: false, point: "char.read", exerciseId: "是" },
    { at: at(1), kind: "script", band: 1, correct: true, point: "char.read", exerciseId: "是" },
    { at: at(2), kind: "script", band: 1, correct: true, point: "char.read", exerciseId: "的" },
    // The same character answered again does not add a second row to the count.
    { at: at(3), kind: "script", band: 1, correct: true, point: "char.read", exerciseId: "的" },
    // A different point does not leak into this one.
    { at: at(4), kind: "script", band: 1, correct: false, point: "char.decompose", exerciseId: "是" },
    // Other drills are not character evidence.
    { at: at(5), kind: "tone", band: 1, correct: false },
  ];

  const read = scriptProgress(log, "char.read", CHAR_READ_ITEMS);
  assert.equal(read.characters, 2);
  assert.equal(read.correct, 2);
  assert.equal(read.rate, 1);
  assert.equal(read.missing, CHAR_READ_ITEMS - 2);

  const decompose = scriptProgress(log, "char.decompose", CHAR_DECOMPOSE_ITEMS);
  assert.equal(decompose.characters, 1);
  assert.equal(decompose.correct, 0);
});

test("progress on nothing is zero, not a division by zero", () => {
  const empty = scriptProgress([], "char.read", CHAR_READ_ITEMS);
  assert.deepEqual(empty, { characters: 0, correct: 0, rate: 0, missing: CHAR_READ_ITEMS });
});

// ---------------------------------------------------------------------------
// Vocabulary size
// ---------------------------------------------------------------------------

/**
 * A log that answers `perSlice` words from each fifth of the level's range,
 * the first `correct` of them right.
 */
function vocabRun(
  level: number,
  perSlice: number,
  correct: number | ((index: number) => boolean),
  point = vocabPoint(level),
): PracticeAttempt[] {
  const width = Math.floor(level / 5);
  const log: PracticeAttempt[] = [];
  let made = 0;
  for (let slice = 0; slice < 5; slice += 1) {
    for (let index = 0; index < perSlice; index += 1) {
      const rank = slice * width + 1 + index;
      log.push({
        at: "2026-11-28T10:00:00.000Z",
        kind: "vocab",
        band: 1,
        correct: typeof correct === "function" ? correct(made) : made < correct,
        point,
        exerciseId: `w${String(made).padStart(5, "0")}`,
        rank,
      });
      made += 1;
    }
  }
  return log;
}

test("a vocabulary estimate waits for forty words", () => {
  const estimate = vocabEstimate(vocabRun(500, 7, 35), 500);
  assert.equal(estimate.items, 35);
  assert.equal(estimate.judged, false);
  assert.equal(estimate.missing, VOCAB_MIN_ITEMS - 35);
});

test("answering every sampled word estimates the whole level", () => {
  const estimate = vocabEstimate(vocabRun(500, 8, 40), 500);
  assert.equal(estimate.judged, true);
  assert.equal(estimate.rate, 1);
  assert.equal(Math.round(estimate.known), 500);
  assert.equal(estimate.missing, 0);
});

test("corrects the rate for guessing, so a raw 90% is not a known 90%", () => {
  const estimate = vocabEstimate(vocabRun(500, 8, 36), 500);
  assert.equal(estimate.raw, 0.9);
  assert.ok(estimate.rate < VOCAB_PASS, `corrected rate ${estimate.rate}`);
  assert.ok(Math.abs(estimate.rate - (0.9 - 0.25) / 0.75) < 1e-9);
});

test("a quarter-right score is ignorance, not a floor", () => {
  // Two of eight right in every slice: exactly the guess floor, everywhere.
  const estimate = vocabEstimate(vocabRun(1500, 8, (index) => index % 4 === 0), 1500);
  assert.equal(estimate.raw, 0.25);
  assert.equal(estimate.rate, 0);
  assert.equal(estimate.known, 0);
});

test("counts a word once, at its latest answer", () => {
  const repeated = Array.from({ length: 60 }, (_, index) => ({
    at: "2026-11-28T10:00:00.000Z",
    kind: "vocab" as const,
    band: 1,
    correct: true,
    point: vocabPoint(500),
    exerciseId: "w00001",
    rank: 3 + (index % 4),
  }));
  const estimate = vocabEstimate(repeated, 500);
  assert.equal(estimate.items, 1);
  assert.equal(estimate.judged, false, "one word ground sixty times is one word");
});

test("keeps levels apart and ignores words with no rank", () => {
  const log: PracticeAttempt[] = [
    ...vocabRun(500, 8, 40),
    ...vocabRun(1500, 8, 40, vocabPoint(1500)),
    { at: "2026-11-28T10:00:00.000Z", kind: "vocab", band: 1, correct: false, point: vocabPoint(500), exerciseId: "w99999" },
  ];
  assert.equal(vocabEstimate(log, 500).items, 40);
  assert.equal(vocabEstimate(log, 1500).items, 40);
  // A word with no rank cannot be placed in the frequency order, so it is not
  // evidence: counting it would be counting an answer with no position.
  assert.equal(vocabEstimate(log, 500).correct, 40);
});

test("the interval widens as the sample thins", () => {
  const thin = vocabEstimate(vocabRun(9000, 8, 40), 9000);
  const wide = thin.high - thin.low;
  assert.ok(wide > 0, "an interval of zero width would be a claim, not a sample");
  assert.ok(thin.low <= thin.known && thin.known <= thin.high);
});

test("an empty log estimates nothing rather than zero words", () => {
  const estimate = vocabEstimate([], 1500);
  assert.equal(estimate.items, 0);
  assert.equal(estimate.judged, false);
  assert.equal(estimate.known, 0);
  assert.equal(estimate.missing, VOCAB_MIN_ITEMS);
});

test("the interval is widened by the guessing correction, not narrowed", () => {
  // The reported rate is corrected for four-option guessing, so its variance is
  // the raw variance divided by (1 - floor)². Building the interval on the raw
  // proportion understated the width by a third and made the estimator look
  // more precise than forty items can be.
  const estimate = vocabEstimate(vocabRun(4000, 8, 32), 4000);
  assert.equal(estimate.judged, true);
  // 40 items at 80% on four options: half-width is over 300 words on a 4,000 scale.
  assert.ok(estimate.halfWidth > 300, `half-width ${estimate.halfWidth}`);
  assert.ok(estimate.halfWidth < 4000, `half-width ${estimate.halfWidth}`);
  // And the width is what the bounds say it is, so the two cannot drift apart.
  const fromBounds = (estimate.high - estimate.low) / 2;
  assert.ok(Math.abs(estimate.halfWidth - fromBounds) < 1e-9);
});

test("states how many more words would halve the interval", () => {
  const estimate = vocabEstimate(vocabRun(4000, 8, 32), 4000);
  const target = vocabItemsForHalfWidth(4000, estimate.rate, estimate.halfWidth / 2);
  assert.ok(target !== null);
  assert.ok(target > estimate.items, `target ${target} vs items ${estimate.items}`);
  // Answering that many should land near the requested half-width.
  const atTarget = vocabEstimate(vocabRun(4000, Math.ceil(target / 5), 32), 4000);
  assert.ok(atTarget.halfWidth <= estimate.halfWidth, "more items must not widen the interval");
  // A target of zero is unreachable rather than silently satisfied.
  assert.equal(vocabItemsForHalfWidth(4000, 0.8, 0), null);
  // An already-met target needs nothing.
  assert.equal(vocabItemsForHalfWidth(4000, 0.8, 5000), 0);
});

test("an unstorable id is dropped, and says so", () => {
  // The failure this guards against: a drill keyed on `cy-01#1` stores fifty rows
  // with no exerciseId, the evidence rules see nothing, and no page reports a
  // problem. Quiet in production, loud in development.
  const storage = new MemoryStorage();
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };
  try {
    recordPracticeAttempt(attempt({ point: "chengyu.recognise", exerciseId: "cy-01#1" }), storage);
  } finally {
    console.warn = original;
  }

  const [stored] = readPracticeLog(storage);
  assert.equal(stored?.exerciseId, undefined);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]!, /dropped exerciseId "cy-01#1"/);
});

test("a storable id is kept without a warning", () => {
  const storage = new MemoryStorage();
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };
  try {
    recordPracticeAttempt(attempt({ point: "chengyu.recognise", exerciseId: "cy-01.1" }), storage);
  } finally {
    console.warn = original;
  }
  assert.equal(readPracticeLog(storage)[0]?.exerciseId, "cy-01.1");
  assert.deepEqual(warnings, []);
});
