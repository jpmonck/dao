import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  HOURS_TO_PROFICIENCY,
  LESSON_SPINE_HOURS,
  STUDY_SHAPES,
  composeShapedDay,
  dailyAllocation,
  getShape,
  weeklyMinutes,
  weeksToFinishSpine,
  yearlyHours,
  yearsToProficiency,
} from "./shapes";

/**
 * The shape module makes calendar claims, so the arithmetic has to be right and
 * the shapes have to stay honest as they are edited. These tests pin both.
 */

describe("shape definitions", () => {
  it("has unique ids and a coherent schedule for every shape", () => {
    const ids = STUDY_SHAPES.map((shape) => shape.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const shape of STUDY_SHAPES) {
      assert.ok(shape.minutesPerDay > 0, `${shape.id} has no minutes`);
      assert.ok(shape.daysPerWeek >= 1 && shape.daysPerWeek <= 7, `${shape.id} days out of range`);
      assert.ok(shape.sittings >= 1, `${shape.id} has no sittings`);
      assert.ok(shape.honesty.length >= 1, `${shape.id} needs at least one honest caveat`);
      assert.ok(shape.forWhom.length > 20, `${shape.id} needs a real "for whom"`);
    }
  });

  it("has splits that sum to one", () => {
    for (const shape of STUDY_SHAPES) {
      const sum =
        shape.split.review + shape.split.lesson + shape.split.input + shape.split.output;
      assert.ok(
        Math.abs(sum - 1) < 1e-9,
        `${shape.id} split sums to ${sum}, not 1`,
      );
    }
  });

  it("grows monotonically in daily volume", () => {
    const minutes = STUDY_SHAPES.map((shape) => shape.minutesPerDay);
    for (let i = 1; i < minutes.length; i += 1) {
      assert.ok(
        minutes[i] > minutes[i - 1],
        `shape ${STUDY_SHAPES[i].id} is not larger than ${STUDY_SHAPES[i - 1].id}`,
      );
    }
  });

  it("shifts time from lessons toward input as volume rises", () => {
    const lessonShares = STUDY_SHAPES.map((shape) => shape.split.lesson);
    for (let i = 1; i < lessonShares.length; i += 1) {
      assert.ok(
        lessonShares[i] <= lessonShares[i - 1],
        `lesson share went up at ${STUDY_SHAPES[i].id}; volume should move toward input`,
      );
    }
    // The heaviest shape must be mostly input and output, not lessons.
    const heaviest = STUDY_SHAPES[STUDY_SHAPES.length - 1];
    assert.ok(
      heaviest.split.input + heaviest.split.output >= 0.7,
      "the heaviest shape should be mostly input and output",
    );
  });

  it("splits long days into several sittings", () => {
    const heaviest = getShape("sabbatical");
    assert.ok(
      heaviest.sittings >= 3,
      "an eight-hour shape must be more than one sitting",
    );
  });

  it("allocations always add up to the day", () => {
    for (const shape of STUDY_SHAPES) {
      const a = dailyAllocation(shape);
      assert.equal(
        a.review + a.lesson + a.input + a.output,
        shape.minutesPerDay,
        `${shape.id} allocation does not sum to the day`,
      );
    }
  });
});

describe("calendar arithmetic", () => {
  it("computes weekly minutes from the schedule", () => {
    assert.equal(weeklyMinutes(getShape("steady")), 125);
    assert.equal(weeklyMinutes(getShape("sabbatical")), 2880);
  });

  it("reports yearly hours consistent with the weekly figure", () => {
    const steady = getShape("steady");
    assert.ok(Math.abs(yearlyHours(steady) - (125 * 52) / 60) < 1e-9);
  });

  it("says that a small shape takes decades", () => {
    const years = yearsToProficiency(getShape("spark"));
    assert.ok(years > 25, `10 min/day should be measured in decades, got ${years.toFixed(1)} years`);
  });

  it("says that only the full-time shape fits inside a year", () => {
    assert.ok(yearsToProficiency(getShape("sabbatical")) < 1.2);
    assert.ok(yearsToProficiency(getShape("intensive")) > 2);
  });

  it("finishes the lesson spine in weeks at full-time volume", () => {
    // Even at eight hours a day the spine takes about two months, because only a
    // fraction of a day can be new lessons. Saying otherwise would be a lie.
    assert.ok(weeksToFinishSpine(getShape("sabbatical")) < 12);
    assert.ok(weeksToFinishSpine(getShape("spark")) > 100);
  });

  it("finishes the spine faster at every step up in volume", () => {
    const weeks = STUDY_SHAPES.map((shape) => weeksToFinishSpine(shape));
    for (let i = 1; i < weeks.length; i += 1) {
      assert.ok(
        weeks[i] < weeks[i - 1],
        `${STUDY_SHAPES[i].id} (${weeks[i].toFixed(0)} wk) is not faster than ${STUDY_SHAPES[i - 1].id} (${weeks[i - 1].toFixed(0)} wk)`,
      );
    }
  });

  it("keeps the proficiency target in the documented ballpark", () => {
    assert.equal(HOURS_TO_PROFICIENCY, 2200);
    assert.ok(LESSON_SPINE_HOURS > 40 && LESSON_SPINE_HOURS < 70);
    // Lessons must be a small fraction of the road, or the whole premise is wrong.
    assert.ok(LESSON_SPINE_HOURS / HOURS_TO_PROFICIENCY < 0.05);
  });
});

describe("composing a day", () => {
  it("never returns an empty day for a real shape", () => {
    for (const shape of STUDY_SHAPES) {
      const day = composeShapedDay(shape, { dueCount: 20 });
      assert.ok(day.blocks.length > 0, `${shape.id} produced no blocks`);
      assert.ok(day.studyMinutes > 0, `${shape.id} produced no study time`);
    }
  });

  it("inserts breaks so no study stretch runs past the limit", () => {
    for (const shape of STUDY_SHAPES) {
      const day = composeShapedDay(shape, { dueCount: 30 });
      let stretch = 0;
      for (const block of day.blocks) {
        if (block.kind === "break") {
          stretch = 0;
          continue;
        }
        stretch += block.minutes;
        assert.ok(
          stretch <= 56,
          `${shape.id} ran ${stretch} consecutive minutes without a break`,
        );
      }
    }
  });

  it("gives the full-time shape real breaks between sittings", () => {
    const day = composeShapedDay(getShape("sabbatical"), { dueCount: 150 });
    const breaks = day.blocks.filter((block) => block.kind === "break");
    assert.ok(breaks.length >= 3, `expected several breaks, got ${breaks.length}`);
    assert.ok(day.elapsedMinutes > day.studyMinutes, "breaks must add elapsed time");
  });

  it("keeps a full-time day near the requested volume", () => {
    const shape = getShape("sabbatical");
    const day = composeShapedDay(shape, { dueCount: 100 });
    assert.ok(
      Math.abs(day.studyMinutes - shape.minutesPerDay) <= 15,
      `asked for ${shape.minutesPerDay} minutes, composed ${day.studyMinutes}`,
    );
  });

  it("does not let a huge review backlog swallow the whole day", () => {
    const shape = getShape("steady");
    const day = composeShapedDay(shape, { dueCount: 5000 });
    const review = day.blocks
      .filter((block) => block.kind === "review")
      .reduce((sum, block) => sum + block.minutes, 0);
    assert.ok(
      review <= shape.minutesPerDay * 0.55,
      `review took ${review} of ${shape.minutesPerDay} minutes`,
    );
    // But it must still be reported, not silently dropped.
    assert.ok(review > 0, "a backlog should still produce a review block");
  });

  it("moves lesson minutes into input when the spine is finished", () => {
    const shape = getShape("serious");
    const withLesson = composeShapedDay(shape, { dueCount: 0, hasLesson: true });
    const withoutLesson = composeShapedDay(shape, { dueCount: 0, hasLesson: false });
    assert.ok(
      withoutLesson.studyMinutes >= withLesson.studyMinutes,
      "a finished spine should not shrink the day",
    );
    const kinds = withoutLesson.blocks.map((block) => block.kind);
    assert.ok(!kinds.includes("lesson"), "no lesson block when the spine is done");
    assert.ok(kinds.includes("input"), "input should absorb the lesson minutes");
  });

  it("links every study block somewhere real", () => {
    const day = composeShapedDay(getShape("intensive"), { dueCount: 10, hasLesson: true });
    for (const block of day.blocks) {
      if (block.kind === "break") {
        assert.equal(block.href, null, "a break should not link anywhere");
        continue;
      }
      assert.ok(block.href && block.href.startsWith("/"), `${block.kind} has no href`);
    }
  });

  it("warns explicitly on the shapes that need a warning", () => {
    assert.ok(composeShapedDay(getShape("sabbatical")).caution, "sabbatical needs a caution");
    assert.ok(composeShapedDay(getShape("intensive")).caution, "intensive needs a caution");
  });

  it("never schedules the same lesson more than once", () => {
    for (const shape of STUDY_SHAPES) {
      const day = composeShapedDay(shape, {
        dueCount: 20,
        hasLesson: true,
        nextUnit: { id: "hsk1-u001", title: "First words 1" },
      });
      const lessons = day.blocks.filter((block) => block.kind === "lesson");
      assert.ok(lessons.length <= 1, `${shape.id} scheduled ${lessons.length} lessons in one day`);
    }
  });

  it("keeps a full-time day's lesson in a single sitting", () => {
    const day = composeShapedDay(getShape("sabbatical"), {
      dueCount: 100,
      hasLesson: true,
      nextUnit: { id: "hsk1-u001", title: "First words 1" },
    });
    const lessonIndex = day.blocks.findIndex((block) => block.kind === "lesson");
    const sit1End = day.blocks.findIndex(
      (block, index) => index > 0 && block.minutes === 10 && block.kind === "break",
    );
    assert.ok(lessonIndex >= 0);
    assert.ok(lessonIndex < sit1End, "the lesson belongs in the first sitting, not spread across all four");
  });

  it("explains itself on every block", () => {
    const day = composeShapedDay(getShape("steady"), { dueCount: 40 });
    for (const block of day.blocks) {
      assert.ok(
        block.reason.length > 20,
        `block ${block.id} has no explanation: "${block.reason}"`,
      );
    }
  });
});
