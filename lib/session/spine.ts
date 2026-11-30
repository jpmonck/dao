/**
 * Where the learner is on the HSK spine.
 *
 * The planner before this module was band-scoped: `nextUnit` searched the
 * current band and fell back to its first unit, so a finished Band 1 re-offered
 * unit 1 forever. The band came from placement and nothing ever moved it.
 *
 * The fix is not a fourth place to store a band. Progress is already recorded
 * unit by unit in `dao.units.v1`, and placement already records the band the
 * learner started at. So the working band is *derived*:
 *
 *   start at the placement band, walk the syllabus in order, and the first
 *   unit that is not finished is where the learner is.
 *
 * That makes the band follow the unit instead of the unit following the band,
 * and it cannot disagree with the completed-unit record because it is computed
 * from it. Placement stays a floor, never a ceiling: a learner who places at
 * Band 2 and finishes it moves to Band 3, and a learner who places at Band 2
 * keeps Band 2 even after a long break.
 *
 * Pure: no storage, no clock. The caller reads the browser and passes the facts.
 */

import { HSK_BANDS, type HskBand } from "@/content/schema";

/** One unit, in the shape both planners already use. */
export interface SpineUnit {
  id: string;
  title: string;
  targetMinutes: number;
  /** The band the unit belongs to, carried so a cross-band day stays honest. */
  band: HskBand;
}

export interface SpinePosition {
  /**
   * The band the next unit belongs to. Every planner call must use this, not
   * the placement band: it is the band the work is actually in.
   */
  band: HskBand;
  /** The next unfinished unit in syllabus order, across bands. Null only when the whole spine is done. */
  unit: SpineUnit | null;
  /** Up to four unfinished units from `unit` onward, in syllabus order. */
  units: SpineUnit[];
  /** 0-based index of `unit` inside `band`; -1 when there is no next unit. */
  bandIndex: number;
  /** Units in `band`, so the header can say "unit 20 of 20". */
  bandUnitCount: number;
  /**
   * The band immediately below `band`, when every one of its units is finished.
   * This is what the hand-off sentence names: "HSK 1 complete — you are working
   * at HSK 2 now."
   */
  completedBand: HskBand | null;
  /** True when every unit in every band is finished. */
  complete: boolean;
  /** 1-based position over the whole spine, or null when nothing is left. */
  curriculumPosition: number | null;
  /** Total units across the bands that were considered. */
  totalUnits: number;
}

function isBand(value: number): value is HskBand {
  return HSK_BANDS.includes(value as HskBand);
}

export interface LocateOptions {
  /**
   * Units per band, in syllabus order. Bands may be sparse; a missing band is
   * skipped rather than treated as finished.
   */
  unitsByBand: Readonly<Record<number, ReadonlyArray<SpineUnit>>>;
  /** Unit ids already finished, in any order. */
  completed: ReadonlyArray<string>;
  /** Placement band, which is a floor rather than a target. Defaults to 1. */
  floorBand?: HskBand;
}

/**
 * Find the next unfinished unit, walking bands in order.
 *
 * Band-local search is the bug this replaces, so the search is deliberately
 * flat: bands are sorted, the placement band is a starting point, and every
 * unit after it is considered in syllabus order.
 */
export function locateOnSpine({
  unitsByBand,
  completed,
  floorBand = 1,
}: LocateOptions): SpinePosition {
  const done = new Set(completed);

  const bands = Object.keys(unitsByBand)
    .map(Number)
    .filter(isBand)
    .sort((left, right) => left - right);

  const totalUnits = bands.reduce((sum, band) => sum + (unitsByBand[band]?.length ?? 0), 0);

  // Placement is a floor. When it points past the last band (or at a band with
  // no units), fall back to the whole spine rather than returning nothing.
  const fromFloor = bands.filter((band) => band >= floorBand);
  const searchable = fromFloor.length > 0 ? fromFloor : bands;

  const firstOpen = searchable.findIndex((band) =>
    (unitsByBand[band] ?? []).some((unit) => !done.has(unit.id)),
  );
  const complete = firstOpen === -1;
  const workingIndex = complete ? searchable.length - 1 : firstOpen;
  const band: HskBand = searchable[workingIndex] ?? floorBand;

  const bandUnits = (unitsByBand[band] ?? []) as ReadonlyArray<SpineUnit>;
  const nextIndex = complete ? -1 : bandUnits.findIndex((unit) => !done.has(unit.id));
  const unit = nextIndex === -1 ? null : bandUnits[nextIndex];

  // The lookahead crosses bands on purpose: when the last unit of a band is
  // today's lesson, the next candidate is the first unit of the next band, not
  // a repeat.
  const units: SpineUnit[] = [];
  for (const candidate of searchable.slice(workingIndex)) {
    for (const entry of unitsByBand[candidate] ?? []) {
      if (done.has(entry.id)) continue;
      units.push(entry);
      if (units.length >= 4) break;
    }
    if (units.length >= 4) break;
  }

  // The band immediately below, in the full list (not the filtered one), so a
  // placement at Band 3 only reads as "Band 2 complete" when it really is.
  const below = bands.filter((entry) => entry < band).at(-1) ?? null;
  const belowUnits = below === null ? [] : unitsByBand[below] ?? [];
  const completedBand =
    below !== null && belowUnits.length > 0 && belowUnits.every((entry) => done.has(entry.id))
      ? below
      : null;

  const unitsBefore = bands
    .filter((entry) => entry < band)
    .reduce((sum, entry) => sum + (unitsByBand[entry]?.length ?? 0), 0);

  return {
    band,
    unit,
    units,
    bandIndex: nextIndex,
    bandUnitCount: bandUnits.length,
    completedBand,
    complete,
    curriculumPosition: complete || nextIndex < 0 ? null : unitsBefore + nextIndex + 1,
    totalUnits,
  };
}

/** The band after `band`, or null at the top of the spine. */
export function nextBand(band: HskBand): HskBand | null {
  const index = HSK_BANDS.indexOf(band);
  return index >= 0 && index < HSK_BANDS.length - 1 ? HSK_BANDS[index + 1] : null;
}
