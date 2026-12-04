import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { localDate, streakOf } from "@/lib/session/model";
import { attendanceDays, evidenceDays } from "./attendance";

/**
 * The streak used to say "No streak yet" to a learner who had just spent twenty
 * minutes on a unit lesson and cleared due cards, because only a finished
 * `/today` session counted. These tests pin the fix, and — more importantly —
 * pin the things it must still refuse to count.
 */

const day = (value: Date) => localDate(value);
const set = (...values: string[]) => new Set(values);

describe("evidenceDays", () => {
  it("counts graded practice attempts", () => {
    const days = evidenceDays(
      { attempts: [{ at: "2026-12-04T09:00:00.000Z" }, { at: "2026-12-04T10:00:00.000Z" }] },
      day,
    );
    assert.equal(days.size, 1, "two attempts on one day are one day");
  });

  it("counts a card only once it has actually been graded", () => {
    const days = evidenceDays(
      {
        reviews: [
          { lastReview: null }, // seeded, never answered
          { lastReview: "2026-12-04T10:44:41.599Z" },
        ],
      },
      day,
    );
    assert.equal(days.size, 1, "a scheduled card is not a studied day");
  });

  it("counts unit completions", () => {
    const days = evidenceDays({ unitTimes: [Date.parse("2026-12-04T10:41:46.237Z")] }, day);
    assert.equal(days.size, 1);
  });

  it("ignores unparseable evidence rather than losing the day", () => {
    const days = evidenceDays(
      {
        attempts: [{ at: "not a date" }],
        reviews: [{ lastReview: "" }],
        unitTimes: [Number.NaN, Number.POSITIVE_INFINITY],
      },
      day,
    );
    assert.equal(days.size, 0);
  });

  it("uses the learner's local day, not UTC", () => {
    // 23:50 local on the 4th. In UTC that can be the 4th or the 5th depending on
    // the offset; the streak must follow the learner's calendar either way.
    const local = new Date(2026, 11, 4, 23, 50);
    const days = evidenceDays({ unitTimes: [local.getTime()] }, day);
    assert.deepEqual([...days], ["2026-12-04"]);
  });

  it("unions every source, deduplicated", () => {
    const days = evidenceDays(
      {
        attempts: [{ at: "2026-12-04T09:00:00" }],
        reviews: [{ lastReview: "2026-12-04T10:00:00" }],
        unitTimes: [new Date(2026, 11, 4, 12, 0).getTime()],
      },
      (value) =>
        `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
          value.getDate(),
        ).padStart(2, "0")}`,
    );
    assert.equal(days.size, 1);
  });
});

describe("attendanceDays", () => {
  it("merges session days with other evidence", () => {
    const merged = attendanceDays(["2026-12-03"], { unitTimes: [new Date(2026, 11, 4).getTime()] }, day);
    assert.deepEqual([...merged].sort(), ["2026-12-03", "2026-12-04"]);
  });
});

describe("streakOf with evidence days", () => {
  it("keeps the old behaviour when no extra days are passed", () => {
    assert.equal(streakOf([], "2026-12-04").days, 0);
  });

  it("starts a streak from a unit lesson alone", () => {
    const streak = streakOf([], "2026-12-04", set("2026-12-04"));
    assert.equal(streak.days, 1);
    assert.equal(streak.atRisk, false, "work done today means the streak is earned");
  });

  it("does not put today's streak at risk once anything was studied", () => {
    const streak = streakOf(
      [{ date: "2026-12-03", finishedAt: "2026-12-03T09:00:00.000Z" }],
      "2026-12-04",
      set("2026-12-04"),
    );
    assert.equal(streak.days, 2);
    assert.equal(streak.atRisk, false);
  });

  it("still ends the run after two missed days, however the days were earned", () => {
    const streak = streakOf([], "2026-12-04", set("2026-12-01", "2026-12-02"));
    assert.equal(streak.days, 0);
    assert.equal(streak.sinceLast, 2);
  });

  it("bridges a single missed day across mixed evidence", () => {
    const streak = streakOf(
      [{ date: "2026-12-01", finishedAt: "2026-12-01T09:00:00.000Z" }],
      "2026-12-04",
      set("2026-12-03", "2026-12-04"),
    );
    assert.equal(streak.days, 3);
    assert.equal(streak.repaired, 1, "the bridged day is reported, not hidden");
  });

  it("ignores junk in the extra days", () => {
    const streak = streakOf([], "2026-12-04", ["", "2026-12-04"] as string[]);
    assert.equal(streak.days, 1);
  });
});
