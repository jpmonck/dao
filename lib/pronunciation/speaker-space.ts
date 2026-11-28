/**
 * Speaker-space tone scoring (pitch scoring v2).
 *
 * ⚠️  MEASURED, NOT SHIPPED. This module is the representation S3b was scoped
 * around; it is scored by `scripts/eval-tone-v2.ts`. It beats the v1 scorer on
 * both cases — citation 66.7% against 65.0%, words 23.4% against 12.8% — and
 * that is the whole of the good news: 23.4% cannot grade a word, so nothing in
 * the app calls this yet and nothing should until it clears the gates in
 * `docs/MASTER_PLAN.md` §S3b. The primitives are correct and tested; the next
 * attempt starts here.
 *
 * The v1 scorer in `tone-scorer.ts` centres every syllable on its own median
 * before comparing it to a template. That deletes the one dimension Mandarin
 * uses to separate T3 from T4: T3 sits low in the speaker's range and T4 starts
 * high and falls. Centred, both are "a shape", and the scorer cannot tell them
 * apart — which is exactly what the golden set measured (citation T3 at 33%).
 *
 * This module keeps pitch level by mapping a contour into **Chao space** using
 * the speaker's own range:
 *
 *   Chao level = 1 + 4 * (st - low) / (high - low)     clamped to [1, 5]
 *
 * where `low` and `high` are semitone offsets from the speaker's median F0.
 * The range has to come from somewhere *other* than the word being scored,
 * because a word's own range is set by the tones it contains: 妈妈 spans almost
 * nothing while 四十 spans an octave, and normalising by the word's own range
 * would make them look identical. That is why the earlier "shared-level
 * scaling" experiment failed at 6.4%.
 *
 * The range therefore comes from a **reference**: a short calibration the
 * speaker already produces in the tone-repair drill (妈麻马骂, four syllables,
 * four tones). `speakerSpaceFromContours` derives it from that recording, and
 * the range is declared as coming from a reference rather than guessed. When no
 * reference exists, `defaultSpeakerSpace()` is a declared fallback with a
 * one-octave span, and callers should say the score is uncalibrated.
 *
 * Whole words are compared with DTW over the **concatenated** expected path,
 * one segment per syllable, rather than by slicing the learner's contour at
 * estimated boundaries. DTW absorbs the timing difference, so there is no
 * aligner to be wrong: that is a direct response to S3's finding that a better
 * boundary produced a worse score.
 *
 * Why it is not enough, with the numbers `eval-tone-v2.ts` prints:
 *
 * 1. **The measurement is an octave out on half the clips.** The committed
 *    citation set puts one voice's /ma/ at 250 Hz for T1 and 137 Hz for T2 —
 *    reproducible by re-synthesising the same text, so it is in the audio, not
 *    in the corpus. Any level comparison inherits that. Anchoring each clip's
 *    median by whole octaves (`anchorOctaves`) cuts the within-tone spread from
 *    3.1-3.8 to 2.3-2.8 semitones and is part of why v2 now edges out v1, but it
 *    does not make the level trustworthy.
 * 2. **Register varies within a class.** After anchoring, the same tone still
 *    varies by about one Chao level across clips, and two recordings of the
 *    same tone pair can differ by 5 semitones. The between-class signal and the
 *    within-class noise are the same size.
 * 3. **Final syllables are neutralised.** In an isolated two-syllable word the
 *    last T2 does not rise and the last T3 falls flat instead of dipping. That
 *    is normal phrase-final Mandarin; it means citation templates cannot be the
 *    targets for position two, whatever the representation.
 *
 * v1 is immune to (1) and (3) because per-syllable centring throws away exactly
 * the information they corrupt. That is why it scores about as high. The fix is
 * not another representation: it is position-dependent targets calibrated on
 * recordings where the tone is actually realised, and audio that is not an
 * octave out.
 */

import { TONE_TEMPLATES } from '../audio/types';
import type { ToneNumber, ToneVerdict } from './types';
import { normaliseContour } from './tone-scorer';

/** Chao levels run from 1 (speaker floor) to 5 (speaker ceiling). */
export const CHAO_FLOOR = 1;
export const CHAO_CEILING = 5;

/**
 * Speaker range in semitones relative to the speaker's median F0.
 *
 * `lowSt` maps to Chao 1 and `highSt` to Chao 5. Derived from a reference
 * recording by `speakerSpaceFromContours`; never from the utterance being
 * scored.
 */
export interface SpeakerSpace {
  lowSt: number;
  highSt: number;
  /**
   * Where the range came from. `reference` means it was measured from a
   * calibration recording; `default` means the fallback was used and the score
   * is only a rough shape check.
   */
  source: 'reference' | 'default';
}

/**
 * Declared fallback: a one-octave (12-semitone) tone range centred a little
 * above the speaker's median, because T1 and T4's onset sit above the median
 * and T3 dips below it. Used only when no reference recording exists.
 */
export function defaultSpeakerSpace(): SpeakerSpace {
  return { lowSt: -4.5, highSt: 7.5, source: 'default' };
}

/** Trim a fraction of frames from each end, where creak and breath live. */
export function trimEdges(values: ReadonlyArray<number>, fraction = 0.15): number[] {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return [];
  const cut = Math.floor(finite.length * Math.max(0, Math.min(0.45, fraction)));
  return finite.slice(cut, finite.length - cut);
}

function percentile(values: ReadonlyArray<number>, fraction: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const position = Math.max(0, Math.min(1, fraction)) * (sorted.length - 1);
  const low = Math.floor(position);
  const high = Math.min(sorted.length - 1, low + 1);
  const weight = position - low;
  return sorted[low] * (1 - weight) + sorted[high] * weight;
}

/**
 * Build a speaker's Chao space from reference contours.
 *
 * Each contour must already be in semitones relative to the **same** reference
 * (call `toSemitones` once with an explicit `referenceHz` for every clip — using
 * a per-clip median would undo the whole point).
 *
 * The range is the 5th-95th percentile of edge-trimmed frames. Trimming matters:
 * a syllable offset is where the tracker reports creak, and those frames reach
 * an octave below the tone, which would stretch the range and flatten every
 * contrast inside it. Measured on the citation set, untrimmed p5-p95 is 15
 * semitones while the tones themselves occupy about 9 — a third of the Chao
 * space would be creak.
 */
export function speakerSpaceFromContours(contours: ReadonlyArray<ReadonlyArray<number>>, options: { trim?: number } = {}): SpeakerSpace | null {
  const trimmed = contours.flatMap((contour) => trimEdges(contour, options.trim ?? 0.15));
  if (trimmed.length < 8) return null;

  const lowSt = percentile(trimmed, 0.05);
  const highSt = percentile(trimmed, 0.95);
  if (!Number.isFinite(lowSt) || !Number.isFinite(highSt) || highSt - lowSt < 2) return null;

  // Widen by one semitone at each end so the ceiling is reachable: the tones'
  // own extremes are the percentiles, and clamping at exactly p5/p95 would put
  // T1 and T4's onset permanently at 5.0 where their difference disappears.
  return { lowSt: lowSt - 1, highSt: highSt + 1, source: 'reference' };
}

/** Map one semitone offset into Chao levels, clamped to [1, 5]. */
export function chaoLevel(st: number, space: SpeakerSpace): number {
  const span = space.highSt - space.lowSt;
  if (!Number.isFinite(st) || !Number.isFinite(span) || span <= 0) return Number.NaN;
  const level = CHAO_FLOOR + ((CHAO_CEILING - CHAO_FLOOR) * (st - space.lowSt)) / span;
  return Math.max(CHAO_FLOOR, Math.min(CHAO_CEILING, level));
}

/**
 * Split an utterance into syllables at energy valleys.
 *
 * `scoreSequence` divides a contour evenly because it has no audio; given the
 * audio, a boundary belongs where the envelope is quietest between two peaks.
 * That is a real measurement and it is reported with a confidence so a caller
 * can decline to score rather than guess: a word with two vowels and no
 * consonant between them has a shallow valley, and a boundary placed there is
 * a guess wearing a number.
 *
 * Measured on the golden set this places ordered boundaries on every clip, with
 * a mean valley depth of 0.64. Boundary sanity is *not* the binding constraint
 * on tone scoring — S3 showed better boundaries can score worse when the
 * representation has already thrown level away — but it is necessary once level
 * is kept, because a syllable's start and end carry the tone's level anchors.
 *
 * `count` is the number of syllables expected; the result always has `count + 1`
 * times (start, the internal boundaries, end) or is empty when the clip has no
 * usable voicing.
 */
export interface SyllableBoundaries {
  /** Seconds. Length `count + 1`, or empty when nothing was voiced. */
  times: number[];
  /** Mean depth of the internal valleys, 0-1. No internal boundaries means 1. */
  confidence: number;
}

export function alignSyllables(samples: Float32Array, sampleRate: number, count: number): SyllableBoundaries {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length === 0 || count < 1) {
    return { times: [], confidence: 0 };
  }

  // A short window: the gap between syllables is a few tens of milliseconds, and
  // a long window would average it away against the neighbouring vowels.
  const size = Math.round(sampleRate * 0.02);
  const hop = Math.round(sampleRate * 0.005);
  if (size < 8 || samples.length < size) return { times: [], confidence: 0 };

  const frames: Array<{ time: number; rms: number }> = [];
  let peak = 0;
  for (let start = 0; start + size <= samples.length; start += hop) {
    let sum = 0;
    for (let i = 0; i < size; i++) sum += samples[start + i] * samples[start + i];
    const rms = Math.sqrt(sum / size);
    frames.push({ time: (start + size / 2) / sampleRate, rms });
    if (rms > peak) peak = rms;
  }
  if (peak <= 0) return { times: [], confidence: 0 };

  const voiced = frames.filter((frame) => frame.rms > 0.12 * peak);
  if (voiced.length < 2) return { times: [], confidence: 0 };

  const start = voiced[0].time;
  const end = voiced[voiced.length - 1].time;
  const span = end - start;
  const spacing = span / count;
  const times = [start];
  const depths: number[] = [];

  for (let boundary = 1; boundary < count; boundary++) {
    const nominal = start + spacing * boundary;
    const radius = 0.18 * span;

    // Boundaries must stay apart. Without a floor, the first valley after the
    // previous boundary wins and two syllables collapse into one: measured on
    // 金额这个词, that put the first two boundaries 25 ms apart.
    const earliest = times[boundary - 1] + Math.max(0.03, 0.35 * spacing);

    let bestTime = Math.max(earliest, nominal);
    let bestValue = Number.POSITIVE_INFINITY;
    let bestIndex = -1;
    for (let index = 0; index < frames.length; index++) {
      const frame = frames[index];
      if (frame.time < nominal - radius || frame.time > nominal + radius) continue;
      if (frame.time < earliest) continue;
      if (frame.time >= end - 0.02) continue;
      if (frame.rms < bestValue) {
        bestValue = frame.rms;
        bestTime = frame.time;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) {
      times.push(Math.min(end - 0.02, Math.max(earliest, nominal)));
      depths.push(0);
      continue;
    }

    // How far the valley sits below the louder of the two peaks it separates.
    let leftPeak = 0;
    for (let index = Math.max(0, bestIndex - 40); index < bestIndex; index++) {
      if (frames[index].rms > leftPeak) leftPeak = frames[index].rms;
    }
    let rightPeak = 0;
    for (let index = bestIndex + 1; index < Math.min(frames.length, bestIndex + 41); index++) {
      if (frames[index].rms > rightPeak) rightPeak = frames[index].rms;
    }
    const flank = Math.max(leftPeak, rightPeak);
    depths.push(flank > 0 ? Math.max(0, Math.min(1, 1 - bestValue / flank)) : 0);
    times.push(bestTime);
  }

  times.push(end);
  const confidence = depths.length === 0 ? 1 : depths.reduce((sum, depth) => sum + depth, 0) / depths.length;
  return { times, confidence };
}

/** Map a whole semitone contour into Chao levels. */
export function toChao(contour: ReadonlyArray<number>, space: SpeakerSpace): number[] {
  return contour
    .filter((value) => Number.isFinite(value))
    .map((value) => chaoLevel(value, space))
    .filter((value) => Number.isFinite(value));
}

/**
 * Anchor a whole utterance to the speaker's reference by whole octaves.
 *
 * A speaker cannot change register by an octave between two syllables, so a clip
 * whose median sits about twelve semitones from the speaker's median was tracked
 * — or, in the committed set, synthesised — an octave away, and every level
 * comparison after it is wrong by that amount. This differs from
 * `stabiliseOctaves`, which repairs *frames within* a contour that jump an
 * octave; this repairs the contour *as a whole*, which no per-frame pass can
 * see.
 *
 * Inputs are semitones relative to a shared reference (call `toSemitones` once
 * with an explicit `referenceHz`). `referenceSt` is where the speaker's median
 * sits in that scale — 0 when the reference *is* the speaker's median.
 *
 * Measured on the citation set: the within-tone spread of median level falls
 * from 3.1-3.8 to 2.3-2.8 semitones. It is necessary and not sufficient.
 */
export function anchorOctaves(
  contour: ReadonlyArray<number>,
  referenceSt = 0,
): number[] {
  const voiced = contour.filter((value) => Number.isFinite(value));
  if (voiced.length === 0) return [];
  const shift = 12 * Math.round((median(voiced) - referenceSt) / 12);
  if (shift === 0) return voiced;
  return voiced.map((value) => value - shift);
}

/**
 * Canonical Chao trajectory for a tone, from the same templates v1 uses, so the
 * two scorers compare against the same targets rather than different ones.
 *
 * `position` selects which realisation is being asked for. A syllable read on
 * its own, or in a drill, is the citation form; the last syllable of a word is
 * produced phrase-finally, where the tone is realised over a shorter range and
 * Tone 3 is a half-dip rather than a full dip-and-rise. Grading the first
 * against the second is the mismatch Gate B exists to fix.
 */
export function chaoTemplate(tone: ToneNumber, position: ToneTargetPosition = 'citation'): number[] {
  const heights = position === 'final' ? PHRASE_FINAL_HEIGHTS[tone] : TONE_TEMPLATES[tone];
  return heights.map((height) => CHAO_FLOOR + (CHAO_CEILING - CHAO_FLOOR) * height);
}

/**
 * Phrase-final shapes, in the same 0..1 height space as `TONE_TEMPLATES`.
 *
 * These are the standard attested realisations (44, 34, 21, 51), not numbers
 * fitted to the golden set: T1 loses its final step, T2 rises over a raised
 * floor, T3 loses the final rise and stays low, T4 is largely unchanged. The
 * point of declaring them here is that the choice can be argued with, rather
 * than being hidden inside a fitted constant.
 */
export const PHRASE_FINAL_HEIGHTS: Record<ToneNumber, number[]> = {
  0: [0.42, 0.4, 0.38, 0.36, 0.34],
  1: [0.78, 0.78, 0.76, 0.75, 0.74],
  2: [0.55, 0.62, 0.72, 0.83, 0.92],
  3: [0.45, 0.38, 0.3, 0.22, 0.15],
  4: [0.95, 0.8, 0.55, 0.28, 0.1],
};

/** Points each syllable contributes to the expected word path. */
const POINTS_PER_SYLLABLE = 20;

/**
 * Which realisation of a tone the target describes. `citation` is a syllable
 * with its own stress; `final` is the last syllable of a word, where the tone
 * is compressed and Tone 3 loses its final rise.
 */
export type ToneTargetPosition = 'citation' | 'final';

/** The expected Chao path for a tone sequence, concatenated syllable by syllable. */
export function expectedPath(
  tones: ReadonlyArray<ToneNumber>,
  options: { finalPosition?: ToneTargetPosition } = {},
): number[] {
  const finalPosition = options.finalPosition ?? 'citation';
  const out: number[] = [];
  tones.forEach((tone, index) => {
    const isFinal = finalPosition === 'final' && index === tones.length - 1;
    // Concatenate rather than smooth across the join: a syllable boundary is a
    // real discontinuity in Chao space (T4 ends at 1, the next T1 starts at 5),
    // and smoothing it would delete the level jump that separates sequences.
    out.push(...normaliseContour(chaoTemplate(tone, isFinal ? 'final' : 'citation'), POINTS_PER_SYLLABLE));
  });
  return out;
}

export interface SpeakerSpaceScore {
  /** Mean absolute Chao-level error along the DTW path. */
  distance: number;
  /** 0-100, provisional mapping. */
  score: number;
  verdict: ToneVerdict;
}

/**
 * Provisional boundaries, in Chao levels. A whole level of mean error is a
 * large miss (the entire space is four levels wide), so these are deliberately
 * tight; they are measured, not fitted, and printed by `pnpm tone:eval`.
 */
const MATCH_CHAO = 0.55;
const CLOSE_CHAO = 0.9;

export interface SpeakerSpaceOptions {
  /**
   * Remove one offset per utterance before comparing.
   *
   * Measured on the golden set, the same voice's T1 sits about five semitones
   * above the median in one word and one semitone below it in another — a
   * register difference larger than a whole Chao level. Absolute level alone is
   * therefore not usable, and per-utterance centring is what keeps the level
   * *contrast between syllables* while dropping the key.
   *
   * Default false: the caller decides, because centring a single syllable
   * throws away the only level information it has.
   */
  centre?: boolean;
  /**
   * Score against the phrase-final realisation of the last tone rather than the
   * citation one. A drill says the whole word, so its last syllable is
   * phrase-final and is not being asked to produce a full citation contour.
   */
  finalPosition?: ToneTargetPosition;
}

export function scoreInSpeakerSpace(
  observedChao: ReadonlyArray<number>,
  tones: ReadonlyArray<ToneNumber>,
  options: SpeakerSpaceOptions = {},
): SpeakerSpaceScore {
  const path = [...observedChao].filter((value) => Number.isFinite(value));
  if (path.length < 2 || tones.length === 0) {
    return { distance: Number.POSITIVE_INFINITY, score: 0, verdict: 'wrong' };
  }
  let expected = expectedPath(tones, { finalPosition: options.finalPosition });
  let observed = observedPath(path);
  if (options.centre) {
    const observedOffset = median(observed);
    const expectedOffset = median(expected);
    observed = observed.map((value) => value - observedOffset);
    expected = expected.map((value) => value - expectedOffset);
  }
  const distance = dtw(observed, expected);
  const verdict: ToneVerdict =
    distance < MATCH_CHAO ? 'match' : distance < CLOSE_CHAO ? 'close' : 'wrong';
  return { distance, score: distanceToScore(distance), verdict };
}

function observedPath(values: number[]): number[] {
  return normaliseContour(values, Math.max(10, Math.round(values.length / 2)));
}

/**
 * DTW with a band, imported lazily to avoid a cycle with v1. Kept local so the
 * two scorers can be compared without one silently changing the other.
 */
function dtw(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0) return Number.POSITIVE_INFINITY;
  if (a.length > b.length) return dtw(b, a);
  const n = a.length;
  const m = b.length;
  const band = Math.max(m - n, Math.ceil(0.2 * Math.max(n, m)));
  const width = m + 1;
  const cost = new Float64Array((n + 1) * width).fill(Number.POSITIVE_INFINITY);
  const steps = new Int32Array((n + 1) * width);
  cost[0] = 0;
  for (let i = 1; i <= n; i++) {
    const from = Math.max(1, i - band);
    const to = Math.min(m, i + band);
    for (let j = from; j <= to; j++) {
      const local = Math.abs(a[i - 1] - b[j - 1]);
      let best = cost[(i - 1) * width + (j - 1)];
      let bestSteps = steps[(i - 1) * width + (j - 1)];
      if (cost[(i - 1) * width + j] < best) {
        best = cost[(i - 1) * width + j];
        bestSteps = steps[(i - 1) * width + j];
      }
      if (cost[i * width + (j - 1)] < best) {
        best = cost[i * width + (j - 1)];
        bestSteps = steps[i * width + (j - 1)];
      }
      if (!Number.isFinite(best)) continue;
      cost[i * width + j] = best + local;
      steps[i * width + j] = bestSteps + 1;
    }
  }
  const total = cost[n * width + m];
  const count = steps[n * width + m];
  if (!Number.isFinite(total) || count <= 0) return Number.POSITIVE_INFINITY;
  return total / count;
}

/** Provisional distance -> score mapping, mirroring v1's logistic shape. */
function distanceToScore(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  const steepness = 6;
  const midpoint = 0.75;
  return Math.round(100 / (1 + Math.exp(steepness * (distance - midpoint))));
}

function median(values: ReadonlyArray<number>): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}
