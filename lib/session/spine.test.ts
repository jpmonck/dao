import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HskBand } from "@/content/schema";
import { getUnits } from "@/lib/content/load";
import { locateOnSpine, type SpineUnit } from "@/lib/session/spine";

const HSK_BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

/** The real spine, in the shape /today passes to the view. */
function realUnitsByBand(): Record<number, SpineUnit[]> {
  const byBand: Record<number, SpineUnit[]> = {};
  for (const band of [1, 2, 3, 4, 5, 6, 7] as const) {
    byBand[band] = getUnits(band).map((unit) => ({
      id: unit.id,
      title: unit.title,
      targetMinutes: unit.targetMinutes,
      band: unit.band as HskBand,
    }));
  }
  return byBand;
}

function bandUnitIds(band: HskBand): string[] {
  return getUnits(band).map((unit) => unit.id);
}

describe("the spine walks across bands", () => {
  const unitsByBand = realUnitsByBand();

  it("a finished Band 1 hands over to hsk2-u001, not to a Band 1 unit and not to null", () => {
    // The exact regression that would have hit the owner on day 21: Band 1 has
    // twenty units, and the old search was band-scoped with a fallback to
    // units[0], so the day re-offered a unit already finished.
    const completed = bandUnitIds(1);
    assert.equal(completed.length, 20, "Band 1 is twenty units; the walk depends on it");

    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    assert.equal(position.unit?.id, "hsk2-u001");
    assert.equal(position.band, 2, "the band follows the unit");
    assert.notEqual(position.unit?.id, "hsk1-u001", "never fall back to the band's first unit");
    assert.equal(position.bandIndex, 0);
    assert.equal(position.bandUnitCount, getUnits(2).length);
    assert.equal(position.completedBand, 1, "the hand-off names HSK 1");
    assert.equal(position.complete, false);
  });

  it("the last unit of a band is the next unit until it is finished", () => {
    const completed = bandUnitIds(1).slice(0, 19);
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    assert.equal(position.unit?.id, "hsk1-u020");
    assert.equal(position.band, 1);
    assert.equal(position.bandIndex, 19);
    assert.equal(position.completedBand, null, "the band is not complete yet");
    assert.equal(position.curriculumPosition, 20);
  });

  it("finishing the last unit produces an explicit band-complete state, never units[0]", () => {
    const completed = bandUnitIds(1);
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    // The state is explicit: the caller can say "HSK 1 complete, now at HSK 2"
    // instead of silently showing a new unit under the old band heading.
    assert.equal(position.completedBand, 1);
    assert.equal(position.band, 2);
    assert.equal(position.unit?.id, "hsk2-u001");
  });

  it("keeps walking when a second band is finished too", () => {
    const completed = [...bandUnitIds(1), ...bandUnitIds(2)];
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    assert.equal(position.band, 3);
    assert.equal(position.unit?.id, "hsk3-u001");
    assert.equal(position.completedBand, 2, "the most recently finished band is named");
  });

  it("returns an explicit complete state, not a unit, when nothing is left", () => {
    const completed = HSK_BANDS.flatMap((band) => bandUnitIds(band));
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    assert.equal(position.unit, null);
    assert.equal(position.complete, true);
    assert.equal(position.curriculumPosition, null);
    assert.equal(position.units.length, 0);
  });
});

describe("the lookahead crosses bands", () => {
  const unitsByBand = realUnitsByBand();

  it("offers the next band's first units when the current band is almost done", () => {
    const completed = bandUnitIds(1).slice(0, 19);
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 1 });

    assert.deepEqual(
      position.units.map((unit) => unit.id),
      ["hsk1-u020", "hsk2-u001", "hsk2-u002", "hsk2-u003"],
    );
  });
});

describe("placement is a floor", () => {
  const unitsByBand = realUnitsByBand();

  it("does not start a placed learner at Band 1", () => {
    const position = locateOnSpine({ unitsByBand, completed: [], floorBand: 3 });
    assert.equal(position.band, 3);
    assert.equal(position.unit?.id, "hsk3-u001");
  });

  it("does not claim a band is complete just because the learner placed above it", () => {
    // Placed at Band 3 with nothing finished: HSK 2 is not complete, and the
    // hand-off sentence must not say it is.
    const position = locateOnSpine({ unitsByBand, completed: [], floorBand: 3 });
    assert.equal(position.completedBand, null);
  });

  it("finishes the placed band before moving on", () => {
    const completed = bandUnitIds(3);
    const position = locateOnSpine({ unitsByBand, completed, floorBand: 3 });
    assert.equal(position.band, 4);
    assert.equal(position.unit?.id, "hsk4-u001");
    assert.equal(position.completedBand, 3);
  });
});

describe("a sparse or hostile band map", () => {
  it("skips bands with no units instead of treating them as finished", () => {
    const unitsByBand = realUnitsByBand();
    delete unitsByBand[2];
    const position = locateOnSpine({ unitsByBand, completed: bandUnitIds(1), floorBand: 1 });
    assert.equal(position.band, 3, "Band 2 has no units, so Band 3 is the next work");
  });

  it("survives being handed only one band", () => {
    const unitsByBand = realUnitsByBand();
    const position = locateOnSpine({
      unitsByBand: { 1: unitsByBand[1] },
      completed: bandUnitIds(1),
      floorBand: 1,
    });
    assert.equal(position.unit, null);
    assert.equal(position.complete, true);
    assert.equal(position.completedBand, null, "there is no lower band to name");
  });
});
