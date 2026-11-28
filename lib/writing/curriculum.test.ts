import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BAND_UNLOCK_SHARE,
  PASSES_TO_LEARN,
  SESSION_SIZE,
  bandProgress,
  isDue,
  isLearned,
  openBands,
  overallProgress,
  parseWritingProgress,
  recordWritingAttempt,
  reviewIntervalMs,
  selectSession,
  type WritingItem,
  type WritingProgress,
} from "@/lib/writing/curriculum";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_700_000_000_000;

function items(count: number, band: number, offset = 0): WritingItem[] {
  // Real characters are not needed for queue logic; the ids must be single
  // characters because progress rejects anything else.
  const alphabet = "一二三四五六七八九十百千万亿人大小上下中";
  return Array.from({ length: count }, (_, index) => ({
    hanzi: alphabet[(index + offset) % alphabet.length]!,
    pinyin: "yi",
    band,
  }));
}

function learnAll(list: WritingItem[], passes = PASSES_TO_LEARN, at = NOW - 40 * DAY): WritingProgress {
  const progress: WritingProgress = {};
  for (const item of list) progress[item.hanzi] = { passes, attempts: passes, lastAt: at };
  return progress;
}

describe("writing progress", () => {
  it("starts empty and refuses garbage", () => {
    assert.deepEqual(parseWritingProgress(null), {});
    assert.deepEqual(parseWritingProgress("{"), {});
    assert.deepEqual(parseWritingProgress("[1,2]"), {});
    assert.deepEqual(parseWritingProgress('{"一": 5}'), {});
    assert.deepEqual(parseWritingProgress('{"一": {"passes": "2"}}'), {});
  });

  it("rejects entries that are not single characters", () => {
    const parsed = parseWritingProgress('{"我们": {"passes": 2, "attempts": 2, "lastAt": 1}}');
    assert.deepEqual(parsed, {});
  });

  it("counts a pass only when the shape matched", () => {
    let progress = recordWritingAttempt("一", false, {}, NOW);
    assert.equal(progress["一"]!.passes, 0);
    assert.equal(progress["一"]!.attempts, 1);
    progress = recordWritingAttempt("一", true, progress, NOW + 1000);
    assert.equal(progress["一"]!.passes, 1);
    assert.equal(progress["一"]!.attempts, 2);
  });

  it("needs two passes before a character is learned", () => {
    let progress = recordWritingAttempt("一", true, {}, NOW);
    assert.equal(isLearned(progress["一"]), false);
    progress = recordWritingAttempt("一", true, progress, NOW + 1000);
    assert.equal(isLearned(progress["一"]), true);
  });

  it("does not count the character as learned after attempts that missed", () => {
    let progress: WritingProgress = {};
    for (let index = 0; index < 10; index += 1) progress = recordWritingAttempt("一", false, progress, NOW + index);
    assert.equal(isLearned(progress["一"]), false);
    assert.equal(progress["一"]!.attempts, 10);
  });
});

describe("review scheduling", () => {
  it("brings a learned character back after its interval, not before", () => {
    const progress = learnAll([{ hanzi: "一", pinyin: "yi", band: 1 }], 2, NOW);
    const interval = reviewIntervalMs(2);
    assert.equal(isDue(progress["一"], NOW + interval - DAY), false);
    assert.equal(isDue(progress["一"], NOW + interval), true);
  });

  it("waits longer after more passes", () => {
    const [first, second, third] = [1, 2, 3].map((passes) => reviewIntervalMs(passes));
    assert.ok(first! < second! && second! < third!);
  });

  it("never schedules an unlearned character for review", () => {
    const progress = recordWritingAttempt("一", true, {}, NOW - 400 * DAY);
    assert.equal(isDue(progress["一"], NOW), false);
  });
});

describe("session selection", () => {
  it("opens only band 1 at the start", () => {
    const pool = items(8, 1);
    assert.deepEqual(openBands(pool, {}), [1]);
  });

  it("opens the next band once a band is mostly learned", () => {
    const band1 = items(10, 1);
    const band2 = items(10, 2, 5);
    const learned = learnAll(band1.slice(0, Math.ceil(10 * BAND_UNLOCK_SHARE)));
    assert.deepEqual(openBands([...band1, ...band2], learned), [1, 2]);
  });

  it("keeps the next band closed while the current one is unfinished", () => {
    const band1 = items(10, 1);
    const band2 = items(10, 2, 5);
    const learned = learnAll(band1.slice(0, 2));
    assert.deepEqual(openBands([...band1, ...band2], learned), [1]);
  });

  it("serves new characters in the order it was given", () => {
    const pool = items(20, 1);
    const session = selectSession(pool, {}, NOW, 5);
    assert.deepEqual(
      session.map((item) => item.hanzi),
      pool.slice(0, 5).map((item) => item.hanzi),
    );
  });

  it("does not repeat characters inside one session", () => {
    const pool = items(20, 1);
    const session = selectSession(pool, {}, NOW, SESSION_SIZE);
    assert.equal(new Set(session.map((item) => item.hanzi)).size, session.length);
  });

  it("puts due reviews first, capped at half the session", () => {
    const pool = items(20, 1);
    const learned = learnAll(pool.slice(0, 6), 2, NOW - 40 * DAY);
    const session = selectSession(pool, learned, NOW, 10);
    const reviewHalf = session.slice(0, 5).every((item) => learned[item.hanzi]);
    assert.ok(reviewHalf, "the first half of the session should be due review");
    assert.equal(session.length, 10);
  });

  it("does not serve a learned character that is not due", () => {
    const pool = items(20, 1);
    const learned = learnAll(pool.slice(0, 6), 2, NOW - 1 * DAY);
    const session = selectSession(pool, learned, NOW, 10);
    assert.equal(
      session.filter((item) => learned[item.hanzi]).length,
      0,
      "recently learned characters should not come back",
    );
  });

  it("returns an empty session when everything is learned and nothing is due", () => {
    const pool = items(20, 1);
    const learned = learnAll(pool, 2, NOW);
    assert.deepEqual(selectSession(pool, learned, NOW, 10), []);
  });

  it("does not pad a session past the pool", () => {
    const pool = items(3, 1);
    assert.equal(selectSession(pool, {}, NOW, 12).length, 3);
  });
});

describe("progress reporting", () => {
  it("counts learned characters in one band", () => {
    const pool = items(10, 1);
    const learned = learnAll(pool.slice(0, 3));
    assert.deepEqual(bandProgress(pool, learned, 1), { learned: 3, total: 10 });
    assert.deepEqual(bandProgress(pool, learned, 2), { learned: 0, total: 0 });
  });

  it("counts the whole list", () => {
    const pool = [...items(10, 1), { hanzi: "好", pinyin: "hao", band: 2 }];
    assert.deepEqual(overallProgress(pool, learnAll(pool.slice(0, 2))), { learned: 2, total: 11 });
  });
});
