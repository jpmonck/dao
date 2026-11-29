import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildRoadmap,
  volumeTable,
  type RoadmapBandInput,
} from "./plan";

function band(input: {
  band: number;
  units: number;
  words: number;
  canDo?: string[];
}): RoadmapBandInput {
  const per = Math.ceil(input.words / input.units);
  return {
    band: input.band,
    units: Array.from({ length: input.units }, (_, index) => ({
      id: `hsk${input.band}-u${String(index + 1).padStart(3, "0")}`,
      index: index + 1,
      title: `Unit ${index + 1}`,
      words: per,
      canDo: [`HSK ${input.band} unit ${index + 1} can-do`],
    })),
  };
}

/** The real spine, roughly: 20 units per band up to HSK 3, then more. */
function spine(): RoadmapBandInput[] {
  return [
    band({ band: 1, units: 20, words: 300 }),
    band({ band: 2, units: 20, words: 199 }),
    band({ band: 3, units: 20, words: 494 }),
    band({ band: 4, units: 25, words: 994 }),
    band({ band: 5, units: 25, words: 1589 }),
  ];
}

describe("the ninety-day arc", () => {
  it("places three bands in ninety days at an hour a day", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    assert.equal(roadmap.wordsPerDay, 12);
    assert.equal(roadmap.reachedBand, 3);
    assert.equal(roadmap.spans.length, 4);
    assert.equal(roadmap.partial?.band, 4);
    assert.ok((roadmap.partial?.unitsDone ?? 0) > 0);
  });

  it("reaches HSK 4 when the day is doubled", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 2 });
    assert.equal(roadmap.wordsPerDay, 24);
    assert.equal(roadmap.reachedBand, 4);
  });

  it("does not invent a band it cannot reach", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 10, hoursPerDay: 1 });
    assert.equal(roadmap.reachedBand, null);
    assert.equal(roadmap.spans.length, 1);
    assert.equal(roadmap.spans[0].band, 1);
    assert.ok(roadmap.spans[0].units.length > 0);
    assert.equal(roadmap.spans[0].complete, false);
    assert.deepEqual(roadmap.partial, {
      band: 1,
      unitsDone: roadmap.spans[0].units.length,
      unitsTotal: 20,
    });
  });

  it("lays every unit down exactly once, in order", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    const placed = roadmap.spans.flatMap((span) => span.units);
    assert.equal(placed.length, roadmap.unitsPlaced);
    assert.equal(new Set(placed.map((unit) => unit.id)).size, placed.length);

    for (let index = 1; index < placed.length; index += 1) {
      const previous = placed[index - 1];
      const current = placed[index];
      assert.ok(
        current.day >= previous.day,
        `${current.id} is placed before ${previous.id}`,
      );
      if (current.band === previous.band) {
        assert.ok(current.index > previous.index, "units inside a band stay in order");
      } else {
        assert.ok(current.band > previous.band, "bands keep their order");
      }
    }
  });

  it("keeps every placed unit inside the window", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    for (const span of roadmap.spans) {
      for (const unit of span.units) {
        assert.ok(unit.day >= 1 && unit.day <= 90, `${unit.id} on day ${unit.day}`);
      }
    }
  });

  it("tiles the window into weeks with no gaps and no overlap", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    assert.equal(roadmap.weeks.length, Math.ceil(90 / 7));
    assert.equal(roadmap.weeks[0].dayStart, 1);
    assert.equal(roadmap.weeks[roadmap.weeks.length - 1].dayEnd, 90);
    roadmap.weeks.forEach((week, index) => {
      assert.equal(week.week, index + 1);
      assert.equal(week.dayEnd - week.dayStart + 1 >= 1, true);
      if (index > 0) assert.equal(week.dayStart, roadmap.weeks[index - 1].dayEnd + 1);
    });
    const days = roadmap.weeks.reduce((total, week) => total + (week.dayEnd - week.dayStart + 1), 0);
    assert.equal(days, 90);
  });

  it("puts a checkpoint on the week a band ends", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    const checkpoints = roadmap.weeks.filter((week) => week.checkpoint);
    assert.ok(checkpoints.length >= 3);
    const first = checkpoints[0];
    assert.equal(first.checkpoint?.label, "HSK 1 complete");
    assert.equal(first.checkpoint?.href, "/exam?band=1");
  });

  it("gives a week a can-do list and the units that produced it", () => {
    const roadmap = buildRoadmap({ bands: spine(), days: 90, hoursPerDay: 1 });
    for (const week of roadmap.weeks) {
      if (week.units === 0) continue;
      assert.ok(week.canDo.length > 0, `week ${week.week} has no can-do`);
      assert.ok(week.first && week.last, `week ${week.week} has no unit range`);
      assert.ok(week.bands.length > 0);
    }
  });

  it("survives an empty spine instead of dividing by zero", () => {
    const roadmap = buildRoadmap({ bands: [], days: 90, hoursPerDay: 1 });
    assert.equal(roadmap.spans.length, 0);
    assert.equal(roadmap.unitsPlaced, 0);
    assert.equal(roadmap.reachedBand, null);
    assert.equal(roadmap.weeks.length, Math.ceil(90 / 7));
    assert.ok(roadmap.weeks.every((week) => week.units === 0));
  });

  it("says what each volume buys, in the same units as the plan", () => {
    const rows = volumeTable({ bands: spine(), days: 90, hours: [0.5, 1, 2] });
    assert.equal(rows.length, 3);
    assert.equal(rows[0].roadmap.wordsPerDay, 6);
    assert.equal(rows[1].roadmap.wordsPerDay, 12);
    assert.equal(rows[2].roadmap.wordsPerDay, 24);
    assert.match(rows[1].headline, /HSK 3 finished/);
    assert.match(rows[2].headline, /HSK 4 finished/);
    assert.ok(rows[0].roadmap.reachedBand! < rows[2].roadmap.reachedBand!);
  });
});
