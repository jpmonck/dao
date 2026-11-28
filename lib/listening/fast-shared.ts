/**
 * Thresholds for counting syllables in fast speech, client-safe.
 *
 * `sound.fast-speech` states its evidence as "shadow a 30-second unscripted clip
 * and match syllable count within 10%". Shadowing cannot be checked in a browser,
 * but the counting half can, and it is the half that fails first: if the syllable
 * boundaries are not heard, the count drifts immediately and no amount of
 * repetition fixes it.
 *
 * Six segments of four to five seconds, about 120 syllables in all. The learner
 * types a count per segment and the error is summed; nothing is revealed until all
 * six are entered, so no segment's answer can be revised from the next one.
 *
 * Ten per cent of 120 syllables is twelve. That is a strict bar and it is the
 * milestone's own — a shadower who is twelve syllables out over thirty seconds has
 * lost the segmentation. Twenty per cent (twenty-four syllables) is not a fail on
 * its own; thirty (thirty-six) is, because a listener that far out is guessing
 * rates rather than hearing boundaries.
 */

export const FAST_POINT = "fast.segment";

/** Segments per item. Six is the whole item, not a sample of it. */
export const FAST_SEGMENTS = 6;

/** Pass: total absolute error at or under this share of the true count. */
export const FAST_PASS_RATIO = 0.1;

/** Fail: total absolute error at or over this share. */
export const FAST_FAIL_RATIO = 0.3;

/** Below this the clip is a few words, not thirty seconds of speech. */
export const FAST_MIN_SECONDS = 20;

/** Anything outside this per segment is a typo or a refusal, not a count. */
export const FAST_MAX_PER_SEGMENT = 60;

export type FastVerdict = "pass" | "fail" | "unjudged";

/**
 * The verdict from the counts alone.
 *
 * Absolute error, not squared and not signed: over-counting and under-counting are
 * the same failure here, which is what "match the syllable count" means.
 */
export function fastVerdict(trueSyllables: number, absoluteError: number): FastVerdict {
  if (trueSyllables <= 0) return "unjudged";
  const ratio = absoluteError / trueSyllables;
  if (ratio <= FAST_PASS_RATIO) return "pass";
  if (ratio >= FAST_FAIL_RATIO) return "fail";
  return "unjudged";
}

export function fastRatio(trueSyllables: number, absoluteError: number): number {
  if (trueSyllables <= 0) return Number.NaN;
  return absoluteError / trueSyllables;
}
