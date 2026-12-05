/**
 * Band arithmetic, without a validator attached.
 *
 * These constants used to live in `content/schema.ts`, next to the zod
 * contracts. A client component only needs `BAND_LABELS[band]` or the list of
 * bands, but importing either from that module evaluated every zod schema at
 * module scope — ~110 kB of validator downloaded and parsed on `/today` and
 * `/learn` for a table of seven strings. The schemas are still the single
 * source of truth for *content*; this module is the part the browser can share
 * without them.
 *
 * `content/schema.ts` re-exports all of this, so server code and scripts need
 * no changes; learner-facing modules should import from here.
 */
export const HSK_BANDS = [1, 2, 3, 4, 5, 6, 7] as const;
export type HskBand = (typeof HSK_BANDS)[number];

/**
 * Band 7 covers the jointly assessed HSK 7-9 advanced paper.
 * Display levels 7, 8, 9 all map to band 7 for curriculum purposes.
 */
export const BAND_LABELS: Record<HskBand, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

export const BAND_SIZES: Record<HskBand, number> = {
  1: 300,
  2: 200,
  3: 500,
  4: 1000,
  5: 1600,
  6: 1800,
  7: 5600,
};

/** Words per unit. Denser at higher bands because items are more abstract. */
export const BAND_UNIT_SIZE: Record<HskBand, number> = {
  1: 15,
  2: 10,
  3: 25,
  4: 40,
  5: 64,
  6: 72,
  7: 140,
};

/** Target length of one audio lesson, in minutes. */
/**
 * Average length of one audio lesson, in minutes — measured, not chosen.
 *
 * These were assertions: 10, 12, 15, 18, 20, 24, 25, picked to feel right. Then
 * the player started scheduling over real clip lengths instead of an estimate,
 * and the lessons could be timed. Band 4 ran 20.4 minutes against a declared
 * 18, band 7 ran 32.9 against 25 — the planner was handing a learner a 25-minute
 * evening containing a 33-minute lesson.
 *
 * The numbers below are the measured means as of the audio in
 * `content/generated/audio-manifest.json`, rounded. `lib/audio/length.test.ts`
 * re-measures them and fails when a band drifts more than a quarter away, so
 * this cannot silently rot the next time the lessons grow.
 */
export const BAND_TARGET_MINUTES: Record<HskBand, number> = {
  1: 11,
  2: 9,
  3: 16,
  4: 20,
  5: 25,
  6: 28,
  7: 33,
};

export const bandCounts = (): Record<HskBand, number> => {
  const out = {} as Record<HskBand, number>;
  for (const band of HSK_BANDS) {
    out[band] = Math.ceil(BAND_SIZES[band] / BAND_UNIT_SIZE[band]);
  }
  return out;
};
