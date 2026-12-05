import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BAND_TARGET_MINUTES } from "../../content/bands";
import { HSK_BANDS, type HskBand } from "../../content/schema";
import { getLessonScript, getUnits } from "../content/load";
import { lessonClock, lessonMinutes, measurableLesson } from "./length";

/**
 * The declared lesson length must stay a measurement of the lessons.
 *
 * `BAND_TARGET_MINUTES` is what the planner budgets with and what the unit page
 * prints, and it started life as a guess. The guess was wrong by up to eight
 * minutes. These tests re-measure the built scripts, so a band that grows or
 * shrinks has to be re-declared rather than quietly drifting.
 */

/** A quarter either way: tight enough to catch a band that moved, loose enough to allow an edit. */
const DRIFT = 0.25;

interface Measure {
  band: HskBand;
  units: number;
  mean: number;
  longest: number;
  shortest: number;
}

function measure(): Measure[] {
  const byBand = new Map<HskBand, number[]>();
  for (const unit of getUnits()) {
    const built = getLessonScript(unit.id);
    if (!built || !measurableLesson(built.script.totalMs)) continue;
    const band = unit.band as HskBand;
    const list = byBand.get(band) ?? [];
    list.push(built.script.totalMs / 60_000);
    byBand.set(band, list);
  }
  return HSK_BANDS.flatMap((band) => {
    const list = byBand.get(band) ?? [];
    if (list.length === 0) return [];
    return [
      {
        band,
        units: list.length,
        mean: list.reduce((sum, value) => sum + value, 0) / list.length,
        longest: Math.max(...list),
        shortest: Math.min(...list),
      },
    ];
  });
}

describe("lesson length", () => {
  const bands = measure();

  it("measures every band it declares", () => {
    assert.deepEqual(
      bands.map((entry) => entry.band),
      [...HSK_BANDS],
      "a band with no measurable lesson means the scripts did not build, not that it is short",
    );
  });

  for (const band of HSK_BANDS) {
    it(`declares HSK ${band} within a quarter of its measured mean`, () => {
      const entry = bands.find((candidate) => candidate.band === band);
      assert.ok(entry, `no measurement for band ${band}`);
      const declared = BAND_TARGET_MINUTES[band];
      const drift = Math.abs(declared - entry.mean) / entry.mean;
      assert.ok(
        drift <= DRIFT,
        `HSK ${band} declares ${declared} min but the lessons average ${entry.mean.toFixed(
          1,
        )} min (${Math.round(drift * 100)}% out). Re-measure and update BAND_TARGET_MINUTES.`,
      );
    });
  }

  it("never declares less than the whole band's lesson time", () => {
    // Understating is the harmful direction: a learner who plans for the
    // declared minutes and is handed a longer lesson runs out of evening.
    for (const entry of bands) {
      const declared = BAND_TARGET_MINUTES[entry.band];
      assert.ok(
        declared >= Math.floor(entry.mean),
        `HSK ${entry.band} declares ${declared} min against a ${entry.mean.toFixed(1)} min mean`,
      );
    }
  });
});

describe("lessonMinutes", () => {
  it("rounds up, so 10:36 is eleven minutes", () => {
    assert.equal(lessonMinutes(10 * 60_000 + 36_000), 11);
    assert.equal(lessonMinutes(10 * 60_000), 10);
  });

  it("reports nothing rather than guessing when there is no timeline", () => {
    assert.equal(lessonMinutes(0), 0);
    assert.equal(lessonMinutes(Number.NaN), 0);
    assert.equal(lessonMinutes(-5), 0);
  });
});

describe("lessonClock", () => {
  it("prints the length the player will count up to", () => {
    assert.equal(lessonClock(636_000), "10:36");
    assert.equal(lessonClock(65_000), "1:05");
    assert.equal(lessonClock(0), "0:00");
  });

  it("survives a broken value", () => {
    assert.equal(lessonClock(Number.NaN), "0:00");
  });
});

describe("measurableLesson", () => {
  it("rejects a lesson shorter than a minute as a broken build", () => {
    assert.equal(measurableLesson(59_000), false);
    assert.equal(measurableLesson(60_000), true);
  });
});
