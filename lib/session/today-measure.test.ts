import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { measureToday, type TodayMeasureInput } from "./today-measure";

/**
 * The risk here is flattering arithmetic: a number that grows when nothing was
 * done, or that quietly counts the same lesson twice. Each test pins one of
 * those.
 */

// A fixed +11 zone, not the runner's. `new Date().getFullYear()` would make
// these tests pass in Sydney and fail in CI, which is the bug this file is
// supposed to catch rather than commit.
const ZONE_OFFSET_MS = 11 * 60 * 60 * 1000;
const localDate = (date: Date): string =>
  new Date(date.getTime() + ZONE_OFFSET_MS).toISOString().slice(0, 10);

const DAY = "2026-12-05";
const at = (iso: string): string => iso;

const base = (over: Partial<TodayMeasureInput> = {}): TodayMeasureInput => ({
  day: DAY,
  toLocalDay: localDate,
  stages: [],
  completed: [],
  units: [],
  unitTimes: new Map(),
  attempts: [],
  reviews: [],
  ...over,
});

describe("measureToday", () => {
  it("counts drill answers and cards as items when nothing recorded a duration", () => {
    // The case that made the old strip say 0: dictation and review with no
    // session and no lesson. The day is not empty, and it must not read as 0.
    const measure = measureToday(
      base({
        attempts: [{ at: at("2026-12-05T01:20:42.000Z") }, { at: at("2026-12-05T01:14:54.000Z") }],
        reviews: [
          { lastReview: at("2026-12-05T02:00:00.000Z") },
          { lastReview: null },
          // 11:00 on 4 December in the +11 zone: yesterday, in local terms.
          { lastReview: at("2026-12-04T00:00:00.000Z") },
        ],
      }),
    );
    assert.equal(measure.minutes, 0);
    assert.equal(measure.untimed, 3, "two answers and one card, the null and yesterday excluded");
    assert.equal(measure.attempts, 2);
    assert.equal(measure.reviews, 1);
  });

  it("adds a unit's declared minutes for a lesson finished today", () => {
    const measure = measureToday(
      base({
        units: [{ id: "hsk1-u001", minutes: 10 }],
        unitTimes: new Map([["hsk1-u001", new Date("2026-12-05T03:00:00.000Z").getTime()]]),
      }),
    );
    assert.equal(measure.minutes, 10);
    assert.equal(measure.includesLesson, true);
    assert.equal(measure.untimed, 0);
  });

  it("does not count a lesson twice when the stage and the unit both record it", () => {
    const when = new Date("2026-12-05T03:00:00.000Z").getTime();
    const measure = measureToday(
      base({
        stages: [{ id: "lesson", kind: "lesson", minutes: 10 }],
        completed: [{ id: "lesson", at: at("2026-12-05T03:00:05.000Z"), minutes: 10 }],
        units: [{ id: "hsk1-u001", minutes: 10 }],
        unitTimes: new Map([["hsk1-u001", when]]),
      }),
    );
    assert.equal(measure.minutes, 10, "one lesson, one ten-minute block");
  });

  it("takes the larger of the two estimates when they disagree", () => {
    // The runner may have stopped early, or the syllabus may be optimistic. The
    // larger figure is the one that does not undersell the work.
    const when = new Date("2026-12-05T03:00:00.000Z").getTime();
    const measure = measureToday(
      base({
        stages: [{ id: "lesson", kind: "lesson", minutes: 18 }],
        completed: [{ id: "lesson", at: at("2026-12-05T03:00:05.000Z"), minutes: 18 }],
        units: [{ id: "hsk1-u001", minutes: 10 }],
        unitTimes: new Map([["hsk1-u001", when]]),
      }),
    );
    assert.equal(measure.minutes, 18);
  });

  it("adds completed non-lesson stages on top of the lesson", () => {
    const measure = measureToday(
      base({
        stages: [
          { id: "lesson", kind: "lesson", minutes: 10 },
          { id: "review", kind: "review", minutes: 3 },
          { id: "speaking", kind: "tutor", minutes: 8 },
        ],
        completed: [
          { id: "lesson", at: at("2026-12-05T03:00:00.000Z"), minutes: 10 },
          { id: "review", at: at("2026-12-05T03:10:00.000Z"), minutes: 3 },
          { id: "speaking", at: at("2026-12-05T03:20:00.000Z"), minutes: 8 },
        ],
      }),
    );
    assert.equal(measure.minutes, 21);
  });

  it("ignores work from other days", () => {
    const measure = measureToday(
      base({
        stages: [{ id: "review", kind: "review", minutes: 5 }],
        completed: [
          { id: "review", at: at("2026-12-05T03:00:00.000Z"), minutes: 5 },
          // 14:00 on 4 December in the +11 zone: yesterday.
          { id: "review", at: at("2026-12-04T03:00:00.000Z"), minutes: 5 },
        ],
      }),
    );
    assert.equal(measure.minutes, 5);
  });

  it("counts a unit with no declared minutes as nothing rather than guessing", () => {
    const measure = measureToday(
      base({
        units: [{ id: "hsk1-u002", minutes: null }],
        unitTimes: new Map([["hsk1-u002", new Date("2026-12-05T05:00:00.000Z").getTime()]]),
      }),
    );
    assert.equal(measure.minutes, 0);
    assert.equal(measure.includesLesson, false);
  });

  it("is zero on a day with nothing in it", () => {
    const measure = measureToday(base());
    assert.deepEqual(measure, {
      minutes: 0,
      untimed: 0,
      attempts: 0,
      reviews: 0,
      includesLesson: false,
    });
  });

  it("rejects nonsense time values instead of propagating NaN", () => {
    const measure = measureToday(
      base({
        stages: [{ id: "review", kind: "review", minutes: Number.NaN }],
        completed: [{ id: "review", at: at("2026-12-05T03:00:00.000Z"), minutes: Number.NaN }],
        units: [{ id: "hsk1-u001", minutes: Number.NaN }],
        unitTimes: new Map([["hsk1-u001", Number.NaN]]),
        attempts: [{ at: "not a date" }],
        reviews: [{ lastReview: "2026-13-45" }],
      }),
    );
    assert.equal(Number.isFinite(measure.minutes), true);
    assert.equal(measure.minutes, 0);
    assert.equal(measure.untimed, 0);
  });
});
