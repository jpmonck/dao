/**
 * Pronunciation coaching on top of the tone scorer.
 *
 * The scorer says *how far* a contour is from the target. A learner needs to
 * know *what shape* they produced instead: level when it should rise, dipping
 * but never arriving, falling from too low. Those are measurable features of
 * the F0 contour, so the feedback is derived, not templated flattery.
 *
 * Browser-safe: no Node APIs, no network.
 */

import type { ToneNumber, ToneVerdict } from "./types";

export interface PracticeWord {
  hanzi: string;
  pinyin: string;
  gloss: string;
  tones: ToneNumber[];
  band: number;
}

export interface ContourShape {
  /** Mean of the first quarter, in speaker-relative semitones. */
  start: number;
  /** Mean of the middle half. */
  middle: number;
  /** Mean of the last quarter. */
  end: number;
  /** Lowest point. */
  low: number;
  /** Highest point. */
  high: number;
  /** Spread between the highest and lowest point. */
  range: number;
  /** Positive when the contour ends above where it started. */
  direction: number;
  /** True when the lowest point sits in the middle third with both ends above it. */
  hasDip: boolean;
  /** Number of usable points. */
  points: number;
}

export function mean(values: readonly number[]): number {
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length === 0) return 0;
  return clean.reduce((sum, value) => sum + value, 0) / clean.length;
}

/**
 * Measure the shape of one syllable's contour.
 *
 * Thresholds are in semitones because pitch perception is roughly logarithmic;
 * 0.5 st is about the smallest change a learner can reliably hear.
 */
export function shapeOf(contour: readonly number[]): ContourShape {
  const values = contour.filter((value) => Number.isFinite(value));
  if (values.length === 0) {
    return {
      start: 0,
      middle: 0,
      end: 0,
      low: 0,
      high: 0,
      range: 0,
      direction: 0,
      hasDip: false,
      points: 0,
    };
  }

  const quarter = Math.max(1, Math.floor(values.length / 4));
  const start = mean(values.slice(0, quarter));
  const end = mean(values.slice(-quarter));
  const middle = mean(values.slice(quarter, Math.max(quarter + 1, values.length - quarter)));
  const low = Math.min(...values);
  const high = Math.max(...values);

  let lowIndex = 0;
  values.forEach((value, index) => {
    if (value < values[lowIndex]!) lowIndex = index;
  });
  const inMiddleThird =
    lowIndex >= Math.floor(values.length / 3) && lowIndex <= Math.ceil((2 * values.length) / 3);
  const hasDip = inMiddleThird && start - low > 0.5 && end - low > 0.4;

  return {
    start,
    middle,
    end,
    low,
    high,
    range: high - low,
    direction: end - start,
    hasDip,
    points: values.length,
  };
}

const TONE_NAME: Record<ToneNumber, string> = {
  0: "neutral",
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
};

export function toneName(tone: number): string {
  return TONE_NAME[(tone as ToneNumber) in TONE_NAME ? (tone as ToneNumber) : 0];
}

/**
 * Explain what the learner actually did, in terms of the target tone.
 *
 * Returns `null` when the contour is too short to say anything honest about.
 */
export function describeToneMiss(
  contour: readonly number[],
  expected: ToneNumber,
): string | null {
  const shape = shapeOf(contour);
  if (shape.points < 3) return null;

  const spread = shape.range.toFixed(1);

  switch (expected) {
    case 1:
      if (shape.range > 2) {
        return `First tone should sit still and high. Yours moved ${spread} semitones — hold it level, like a sustained note.`;
      }
      return null;
    case 2:
      if (shape.direction <= 0.5) {
        return "Second tone has to rise at the end. Yours finished level or lower than it started — send the last third upward.";
      }
      return null;
    case 3:
      if (!shape.hasDip) {
        if (shape.direction < -0.5 && shape.start - shape.low > 1) {
          return "You went down but stayed down. Third tone has to come back up before the syllable ends.";
        }
        if (shape.direction > 1.5) {
          return "You rose, but third tone dips first. Let the voice fall before it comes back up.";
        }
        return "Third tone is the low one: drop into the bottom of your range, then lift slightly.";
      }
      // What matters is the rebound from the dip, not the net direction: a
      // third tone can start high and still end below where it began.
      if (shape.end - shape.low < 0.6) {
        return "You found the dip but did not come back up. Finish the third tone slightly higher than its lowest point.";
      }
      return null;
    case 4:
      if (shape.direction > -1) {
        return "Fourth tone falls sharply from high to low. Yours held on — start higher and let it drop.";
      }
      return null;
    case 0:
      if (shape.range > 2) {
        return "Neutral tone should be short and light. Yours had a full tone's movement — say it faster and quieter.";
      }
      return null;
    default:
      return null;
  }
}

const VERDICT_EN: Record<ToneVerdict, string> = {
  match: "on target",
  close: "close",
  wrong: "off",
};

export function verdictLabel(verdict: ToneVerdict): string {
  return VERDICT_EN[verdict] ?? "off";
}

/** One-line summary for the whole word. */
export function describeResult(
  overall: number,
  verdicts: readonly ToneVerdict[],
): string {
  const wrong = verdicts.filter((verdict) => verdict === "wrong").length;
  const close = verdicts.filter((verdict) => verdict === "close").length;

  if (verdicts.length === 0) return "Not enough voiced pitch to score this attempt.";
  if (wrong === 0 && close === 0) return "Every tone landed where it should. Say it once more at speed.";
  if (wrong === 0) return `Close. ${close === 1 ? "One tone" : `${close} tones`} drifted but the shape was right.`;
  if (overall >= 60) return "The shape is mostly there. Fix the syllable flagged below and try again.";
  return "The contour is not matching yet. Listen to the model once more before recording.";
}

/**
 * Split a contour into equal slices, one per syllable, matching how the scorer
 * divides the utterance. Exported so the UI draws the same slices it scores.
 */
export function splitContour(
  contour: readonly number[],
  count: number,
): number[][] {
  if (count <= 0 || contour.length === 0) return [];
  const slices: number[][] = [];
  for (let index = 0; index < count; index += 1) {
    const start = Math.floor((index * contour.length) / count);
    const end = Math.max(start + 1, Math.floor(((index + 1) * contour.length) / count));
    slices.push(contour.slice(start, Math.min(end, contour.length)));
  }
  return slices;
}

/**
 * Deterministic word selection for practice, seeded by the caller.
 *
 * Prefers one- and two-syllable words: a three-syllable word makes the
 * proportional syllable split too crude to trust, so those are excluded rather
 * than scored badly.
 */
export function pickPracticeWords(
  words: ReadonlyArray<{ hanzi: string; pinyin: string; meanings: string[]; tones: number[]; band: number }>,
  options: {
    count?: number;
    bands?: readonly number[];
    seed?: number;
    /**
     * Put single syllables first. Only a citation form is gradeable today (see
     * `lib/pronunciation/grading.ts`), so a drill that grades should lead with
     * the words it can actually score rather than burying them.
     */
    preferSingleSyllable?: boolean;
  } = {},
): PracticeWord[] {
  const count = Math.max(1, Math.min(40, Math.round(options.count ?? 10)));
  const bands = options.bands && options.bands.length > 0 ? new Set(options.bands) : null;

  const pool = words
    .filter((word) => {
      const syllables = word.tones.length;
      if (syllables < 1 || syllables > 2) return false;
      if (!/^[\u3400-\u9fff]+$/.test(word.hanzi)) return false;
      if (bands && !bands.has(word.band)) return false;
      return word.meanings.length > 0;
    })
    .map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.meanings[0] ?? "",
      tones: word.tones.map((tone) => (tone >= 0 && tone <= 4 ? (tone as ToneNumber) : 0)),
      band: word.band,
    }));

  if (pool.length <= count) return pool;

  // Even sampling across the filtered pool keeps a set from being all one tone.
  const step = pool.length / count;
  const picked: PracticeWord[] = [];
  const offset = options.seed ? (Math.abs(Math.floor(options.seed)) % Math.max(1, Math.floor(step))) : 0;
  for (let index = 0; index < count; index += 1) {
    const word = pool[Math.min(pool.length - 1, Math.floor(offset + index * step))];
    if (word && !picked.includes(word)) picked.push(word);
  }
  // Stable sort: equal-length words keep the even sampling above.
  return options.preferSingleSyllable
    ? picked.sort((a, b) => a.tones.length - b.tones.length)
    : picked;
}
