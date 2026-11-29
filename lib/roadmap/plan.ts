/**
 * The ninety-day arc.
 *
 * Daily planning answers "what now". This answers the question a beginner
 * actually asked: if I do this every day for three months, where do I end up?
 *
 * The model is deliberately crude and stated rather than hidden. Vocabulary is
 * the binding constraint for a beginner — grammar points are few, and reading
 * speed follows word knowledge — so the calendar is driven by new words per
 * day, with the rate as an explicit input. Eleven words an hour is what guided
 * study sustains once retrieval is included; it is an assumption, not a
 * measurement, and the page says so.
 *
 * Pure and deterministic: no dates. A day number is stable, a calendar date is
 * not, and a plan that drifts every time it is opened is not a plan.
 */

export interface RoadmapUnit {
  id: string;
  index: number;
  title: string;
  /** New words this unit teaches. */
  words: number;
  canDo: string[];
}

export interface RoadmapBandInput {
  band: number;
  units: RoadmapUnit[];
}

export interface PlacedUnit extends RoadmapUnit {
  band: number;
  day: number;
}

export interface RoadmapBandSpan {
  band: number;
  startDay: number;
  endDay: number;
  /** Days allotted to the band, including any that fall outside the window. */
  allottedDays: number;
  units: PlacedUnit[];
  /** Units in the whole band, placed or not. */
  unitsTotal: number;
  words: number;
  /** True when every unit of the band is inside the window. */
  complete: boolean;
}

export interface RoadmapCheckpoint {
  label: string;
  href: string;
  note: string;
}

export interface RoadmapWeek {
  week: number;
  dayStart: number;
  dayEnd: number;
  bands: number[];
  units: number;
  newWords: number;
  /** The first and last unit of the week, for a concrete "you are here". */
  first: { band: number; index: number; title: string } | null;
  last: { band: number; index: number; title: string } | null;
  canDo: string[];
  checkpoint: RoadmapCheckpoint | null;
}

export interface Roadmap {
  days: number;
  hoursPerDay: number;
  wordsPerHour: number;
  wordsPerDay: number;
  spans: RoadmapBandSpan[];
  weeks: RoadmapWeek[];
  unitsPlaced: number;
  unitsTotal: number;
  wordsPlaced: number;
  /** Highest band completed inside the window, or null. */
  reachedBand: number | null;
  /** The band the window ends in the middle of, if any. */
  partial: { band: number; unitsDone: number; unitsTotal: number } | null;
}

export interface RoadmapInput {
  bands: RoadmapBandInput[];
  days: number;
  hoursPerDay: number;
  /** New words a learner retains per hour of guided study. */
  wordsPerHour?: number;
}

/**
 * Twelve new words an hour.
 *
 * HSK 1 has 300 words, so at this rate it is about 25 hours of guided study.
 * An hour a day for ninety days is 1,080 word-slots: HSK 1 to 3 (993 words)
 * finished with room to start HSK 4. Pull this number and the whole calendar
 * moves, which is why it is an input rather than a fact in the prose.
 */
export const DEFAULT_WORDS_PER_HOUR = 12;

export function buildRoadmap(input: RoadmapInput): Roadmap {
  const days = Math.max(1, Math.floor(input.days));
  const hoursPerDay = Math.max(0.25, input.hoursPerDay);
  const wordsPerHour = Math.max(1, input.wordsPerHour ?? DEFAULT_WORDS_PER_HOUR);
  const wordsPerDay = Math.max(1, Math.round(wordsPerHour * hoursPerDay));

  const bands = [...input.bands]
    .filter((entry) => entry.units.length > 0)
    .sort((a, b) => a.band - b.band);

  const spans: RoadmapBandSpan[] = [];
  const allUnits: PlacedUnit[] = [];
  const unitsTotal = bands.reduce((total, entry) => total + entry.units.length, 0);
  let cursor = 1;

  for (const band of bands) {
    if (cursor > days) break;
    const words = band.units.reduce((total, unit) => total + unit.words, 0);
    const allottedDays = Math.max(1, Math.ceil(words / wordsPerDay));
    const startDay = cursor;
    const endDay = Math.min(days, startDay + allottedDays - 1);

    const units: PlacedUnit[] = [];
    band.units.forEach((unit, position) => {
      // Spread across the band's *allotted* days, which can be longer than the
      // window when the ninety days end mid-band. Spreading across the window
      // instead would cram every remaining unit into the last few days and make
      // the calendar claim a band was finished when it was not.
      const offset = Math.min(
        allottedDays - 1,
        Math.floor((position * allottedDays) / band.units.length),
      );
      const day = startDay + offset;
      units.push({ ...unit, band: band.band, day });
    });

    const visible = units.filter((unit) => unit.day <= days);
    spans.push({
      band: band.band,
      startDay,
      endDay,
      allottedDays,
      units: visible,
      unitsTotal: band.units.length,
      words: visible.reduce((total, unit) => total + unit.words, 0),
      complete: visible.length === band.units.length && startDay + allottedDays - 1 <= days,
    });
    allUnits.push(...visible);

    cursor = endDay + 1;
  }

  const weeks: RoadmapWeek[] = [];
  const weekCount = Math.ceil(days / 7);
  for (let week = 1; week <= weekCount; week += 1) {
    const dayStart = (week - 1) * 7 + 1;
    const dayEnd = Math.min(days, dayStart + 6);
    const units = allUnits.filter((unit) => unit.day >= dayStart && unit.day <= dayEnd);
    const bandsInWeek = [...new Set(units.map((unit) => unit.band))].sort((a, b) => a - b);
    const canDo = dedupe(units.flatMap((unit) => unit.canDo)).slice(0, 3);

    const finished = spans.find(
      (span) => span.complete && span.endDay >= dayStart && span.endDay <= dayEnd,
    );
    const opening = spans.find(
      (span) => span.endDay >= dayStart && span.endDay <= dayEnd,
    );

    let checkpoint: RoadmapCheckpoint | null = null;
    if (finished) {
      checkpoint = {
        label: `HSK ${finished.band} complete`,
        href: `/exam?band=${finished.band}`,
        note: `Sit a timed HSK ${finished.band} paper before starting the next band. A band you cannot test is a band you did not finish.`,
      };
    } else if (week === weekCount && opening && opening.band >= 4) {
      checkpoint = {
        label: `Halfway through HSK ${opening.band}`,
        href: `/exam?band=${opening.band - 1}`,
        note: `The window ends mid-band. Sit HSK ${opening.band - 1} again and check that the earlier material is still there.`,
      };
    }

    const first = units[0] ?? null;
    const last = units[units.length - 1] ?? null;
    weeks.push({
      week,
      dayStart,
      dayEnd,
      bands: bandsInWeek,
      units: units.length,
      newWords: units.reduce((total, unit) => total + unit.words, 0),
      first: first ? { band: first.band, index: first.index, title: first.title } : null,
      last: last ? { band: last.band, index: last.index, title: last.title } : null,
      canDo,
      checkpoint,
    });
  }

  const completeBands = spans.filter((span) => span.complete);
  const lastSpan = spans[spans.length - 1] ?? null;
  const partial =
    lastSpan && !lastSpan.complete
      ? { band: lastSpan.band, unitsDone: lastSpan.units.length, unitsTotal: bandUnitCount(bands, lastSpan.band) }
      : null;

  return {
    days,
    hoursPerDay,
    wordsPerHour,
    wordsPerDay,
    spans,
    weeks,
    unitsPlaced: allUnits.length,
    unitsTotal,
    wordsPlaced: allUnits.reduce((total, unit) => total + unit.words, 0),
    reachedBand: completeBands.length > 0 ? completeBands[completeBands.length - 1].band : null,
    partial,
  };
}

function bandUnitCount(bands: RoadmapBandInput[], band: number): number {
  return bands.find((entry) => entry.band === band)?.units.length ?? 0;
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * What a given volume per day buys in the window, for the comparison table.
 *
 * Returned as plain rows so the page never re-implements the arithmetic.
 */
export function volumeTable(input: {
  bands: RoadmapBandInput[];
  days: number;
  hours: Array<number>;
}): Array<{ hoursPerDay: number; roadmap: Roadmap; headline: string }> {
  return input.hours.map((hoursPerDay) => {
    const roadmap = buildRoadmap({ bands: input.bands, days: input.days, hoursPerDay });
    const band = roadmap.reachedBand;
    const partial = roadmap.partial;
    const headline = band
      ? partial
        ? `HSK ${band} finished, ${partial.unitsDone} of ${partial.unitsTotal} units into HSK ${partial.band}`
        : `HSK ${band} finished`
      : partial
        ? `${partial.unitsDone} of ${partial.unitsTotal} units into HSK ${partial.band}`
        : "not enough hours to place a single unit";
    return { hoursPerDay, roadmap, headline };
  });
}
