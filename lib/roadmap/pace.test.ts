import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MIN_DAYS_TO_JUDGE, TOLERANCE_UNITS, measurePace, paceSentence } from "./pace";

/**
 * The pace check is the one surface that can flatter a learner, so the tests are
 * mostly about what it refuses to claim: no verdict on day one, no projection
 * from a single afternoon, no "ahead" for somebody who has done nothing.
 */

const COURSE = { unitsTotal: 175, windowDays: 90 };

describe("measurePace", () => {
  it("says nothing encouraging about an empty record", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 0, daysElapsed: 40 });
    assert.equal(pace.status, "not-started");
    assert.equal(pace.deltaUnits, 0);
    assert.equal(pace.projectedUnits, 0);
    assert.equal(pace.unitsPerDay, 0);
  });

  it("refuses to judge before three days have passed", () => {
    // Two units on the first evening is a great start, not evidence of a rate.
    for (const daysElapsed of [0, 1]) {
      const pace = measurePace({ ...COURSE, completedUnits: 2, daysElapsed });
      assert.equal(pace.status, "too-early", `day ${daysElapsed + 1} must not be judged`);
    }
    const third = measurePace({ ...COURSE, completedUnits: 2, daysElapsed: 2 });
    assert.notEqual(third.status, "too-early", "day three is old enough to call");
  });

  it("counts today as a worked day", () => {
    // A completion on the first day with no elapsed days is one active day, so
    // the rate must be the completed count rather than a division by zero.
    const pace = measurePace({ ...COURSE, completedUnits: 1, daysElapsed: 0 });
    assert.equal(pace.activeDays, 1);
    assert.equal(pace.unitsPerDay, 1);
  });

  it("measures against the whole course, not a comfortable target", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 0, daysElapsed: 0 });
    // 175 units in 90 days is just under two a day. The check states it plainly.
    assert.ok(Math.abs(pace.requiredPerDay - 175 / 90) < 1e-9);
  });

  it("calls a real gap behind, and a real surplus ahead", () => {
    // Day 45 of 90: the line is at 87 units.
    const behind = measurePace({ ...COURSE, completedUnits: 20, daysElapsed: 44 });
    assert.equal(behind.status, "behind");
    assert.ok(behind.deltaUnits < -TOLERANCE_UNITS);

    const ahead = measurePace({ ...COURSE, completedUnits: 140, daysElapsed: 44 });
    assert.equal(ahead.status, "ahead");
    assert.ok(ahead.deltaUnits > TOLERANCE_UNITS);
  });

  it("accepts a learner who is a unit or two off the line", () => {
    const expected = Math.floor((175 * 45) / 90);
    const pace = measurePace({ ...COURSE, completedUnits: expected + 1, daysElapsed: 44 });
    assert.equal(pace.status, "on-pace");
    assert.ok(Math.abs(pace.deltaUnits) <= TOLERANCE_UNITS);
  });

  it("never projects past the end of the course", () => {
    // An absurd rate is capped rather than reported as 900 units.
    const pace = measurePace({ ...COURSE, completedUnits: 20, daysElapsed: 2 });
    assert.ok(pace.projectedUnits <= COURSE.unitsTotal);
  });

  it("coerces nonsense input instead of throwing", () => {
    const pace = measurePace({
      unitsTotal: 10,
      windowDays: 0,
      completedUnits: 999,
      daysElapsed: -5,
    });
    assert.equal(pace.completedUnits, 10);
    // A zero-day window clamps to one day, so there is one day of runway left.
    assert.ok(pace.daysRemaining >= 0 && pace.daysRemaining <= 1);
    assert.ok(Number.isFinite(pace.unitsPerDay));
    assert.ok(pace.projectedUnits <= 10);
  });

  it("closes the window once the days are gone", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 60, daysElapsed: 90 });
    assert.equal(pace.status, "window-closed");
    assert.equal(pace.daysRemaining, 0);
  });

  it("does not call a finished course a closed window", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 175, daysElapsed: 90 });
    assert.equal(pace.status, "on-pace");
  });
});

describe("paceSentence", () => {
  it("says the uncomfortable number out loud when nothing is done", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 0, daysElapsed: 0 });
    assert.match(paceSentence(pace, COURSE.windowDays), /1\.9 units a day/);
  });

  it("never promises an outcome", () => {
    const states = [
      { completedUnits: 0, daysElapsed: 0 },
      { completedUnits: 1, daysElapsed: 1 },
      { completedUnits: 30, daysElapsed: 30 },
      { completedUnits: 140, daysElapsed: 30 },
      { completedUnits: 5, daysElapsed: 60 },
      { completedUnits: 60, daysElapsed: 120 },
    ];
    for (const state of states) {
      const pace = measurePace({ ...COURSE, ...state });
      const sentence = paceSentence(pace, COURSE.windowDays);
      assert.doesNotMatch(sentence, /will finish|guarantee|certain/i);
      assert.doesNotMatch(sentence, /FSRS|algorithm|scheduler/i);
      assert.ok(sentence.length > 20, `too terse: ${sentence}`);
    }
  });

  it("states the day and the count for a learner who has started", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 12, daysElapsed: 9 });
    const sentence = paceSentence(pace, COURSE.windowDays);
    assert.match(sentence, /12 units/);
    assert.match(sentence, /day 10/);
  });

  it("keeps the day-one verdict free of judgement", () => {
    const pace = measurePace({ ...COURSE, completedUnits: 3, daysElapsed: 0 });
    const sentence = paceSentence(pace, COURSE.windowDays);
    assert.match(sentence, /[Tt]oo early/);
    assert.ok(pace.activeDays < MIN_DAYS_TO_JUDGE);
  });
});
