/**
 * Pitch-contour tone scoring.
 *
 * ⚠️  WHAT THIS DOES AND DOES NOT DO
 *
 * This module scores the SHAPE of a pitch (F0) contour against the Chao tone
 * templates in `lib/audio/types.ts`. It does **not** judge the correctness of
 * articulation, and it only sees the audio we give it: there is no forced
 * alignment, so syllable boundaries are estimated by splitting the voiced
 * contour proportionally across the expected syllables.
 *
 * The `match` / `close` / `wrong` thresholds (0.8 and 1.6 semitones of
 * normalised DTW cost) and the logistic that turns distance into a 0-100 score
 * are **provisional**. They were chosen by inspection of the template geometry,
 * not fitted to human ratings. Real calibration needs a stratified golden set
 * of teacher-labelled syllables (see docs/research/PRONUNCIATION.md §7); until
 * then treat a tone score as a screening signal, never a verdict.
 *
 * Everything here is pure: no network, no Node APIs, no dependencies beyond
 * the tone templates already in the repo.
 */

import { TONE_TEMPLATES } from '../audio/types';
import type { SyllableToneScore, ToneNumber, ToneVerdict } from './types';

/** Candidate F0 search range (Hz). */
export const MIN_F0_HZ = 60;
export const MAX_F0_HZ = 400;
/** Frame length and hop for the pitch tracker (ms). */
export const PITCH_FRAME_MS = 40;
export const PITCH_HOP_MS = 10;
/** Normalised-autocorrelation peak below which a frame is treated as unvoiced. */
export const VOICING_THRESHOLD = 0.35;
/** Absolute RMS floor: quieter frames are never considered voiced. */
const MIN_RMS = 0.004;
/** Frames quieter than this fraction of the loudest frame are unvoiced. */
const RELATIVE_RMS_GATE = 0.15;

/**
 * Provisional decision boundaries, in normalised DTW distance.
 * They are in the same units as `dtwDistance` (mean absolute semitone error).
 */
const MATCH_DISTANCE = 0.8;
const CLOSE_DISTANCE = 1.6;

/**
 * `TONE_TEMPLATES` are 0-1 Chao-height values, not semitones. Scaling the
 * centred template by 10 turns T4 (0.92 -> 0.14) into a ~7.8-semitone fall,
 * which is the right order of magnitude for a real T4. This factor is part of
 * the provisional calibration.
 */
const TEMPLATE_SEMITONE_SCALE = 10;
/** Points per contour after resampling. */
const CONTOUR_POINTS = 20;

export interface PitchContour {
  /** Frame-centre timestamps in seconds. */
  times: number[];
  /** F0 in Hz. Only voiced frames are included; never NaN. */
  hz: number[];
}

/**
 * Track F0 with a normalised-autocorrelation ("YIN-lite") detector.
 *
 * For each 40 ms frame we search lags corresponding to 60-400 Hz, normalise the
 * autocorrelation by the energy of both windows, take the shortest strong local
 * peak (to avoid octave-down errors), and refine it parabolically. Frames with
 * no peak above `VOICING_THRESHOLD`, or with too little energy, are gated out.
 *
 * Unvoiced frames are omitted rather than emitted as 0 Hz: downstream code
 * must never treat silence as a pitch value.
 */
export function extractPitchContour(samples: Float32Array, sampleRate: number): PitchContour {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length === 0) {
    return { times: [], hz: [] };
  }

  const frameSize = Math.max(8, Math.round((sampleRate * PITCH_FRAME_MS) / 1000));
  const hop = Math.max(1, Math.round((sampleRate * PITCH_HOP_MS) / 1000));
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_F0_HZ));
  const maxLag = Math.min(frameSize - 2, Math.ceil(sampleRate / MIN_F0_HZ));
  if (maxLag <= minLag || samples.length < frameSize) {
    return { times: [], hz: [] };
  }

  // Pre-scan for the loudest frame so the silence gate adapts to quiet clips.
  let peakRms = 0;
  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    let sumSquares = 0;
    for (let i = 0; i < frameSize; i++) {
      const value = samples[start + i];
      sumSquares += value * value;
    }
    const rms = Math.sqrt(sumSquares / frameSize);
    if (rms > peakRms) peakRms = rms;
  }
  if (peakRms <= 0) return { times: [], hz: [] };
  const rmsGate = Math.max(MIN_RMS, RELATIVE_RMS_GATE * peakRms);

  const times: number[] = [];
  const hz: number[] = [];
  const frame = new Float64Array(frameSize);
  const prefixEnergy = new Float64Array(frameSize + 1);
  const correlation = new Float64Array(maxLag + 2);

  for (let start = 0; start + frameSize <= samples.length; start += hop) {
    let mean = 0;
    for (let i = 0; i < frameSize; i++) mean += samples[start + i];
    mean /= frameSize;

    let energy = 0;
    for (let i = 0; i < frameSize; i++) {
      const value = samples[start + i] - mean;
      frame[i] = value;
      energy += value * value;
    }
    if (energy <= 0) continue;

    const rms = Math.sqrt(energy / frameSize);
    if (rms < rmsGate) continue;

    prefixEnergy[0] = 0;
    for (let i = 0; i < frameSize; i++) {
      prefixEnergy[i + 1] = prefixEnergy[i] + frame[i] * frame[i];
    }

    let bestLag = -1;
    let bestCorrelation = -1;

    for (let lag = minLag; lag <= maxLag; lag++) {
      const overlap = frameSize - lag;
      if (overlap < Math.max(4, Math.round(minLag / 2))) {
        correlation[lag] = -1;
        continue;
      }
      let numerator = 0;
      for (let i = 0; i < overlap; i++) {
        numerator += frame[i] * frame[i + lag];
      }
      const referenceEnergy = prefixEnergy[overlap];
      const laggedEnergy = prefixEnergy[frameSize] - prefixEnergy[lag];
      const denominator = Math.sqrt(referenceEnergy * laggedEnergy);
      const value = denominator > 0 ? numerator / denominator : -1;
      correlation[lag] = value;
      if (value > bestCorrelation) {
        bestCorrelation = value;
        bestLag = lag;
      }
    }

    if (bestLag < 0 || bestCorrelation < VOICING_THRESHOLD) continue;

    // Prefer the shortest local peak within 90% of the global peak. This is the
    // cheap YIN heuristic that stops us reporting half the true F0.
    let chosenLag = bestLag;
    for (let lag = minLag + 1; lag <= maxLag - 1; lag++) {
      const value = correlation[lag];
      if (value < Math.max(VOICING_THRESHOLD, 0.9 * bestCorrelation)) continue;
      if (value >= correlation[lag - 1] && value >= correlation[lag + 1]) {
        chosenLag = lag;
        break;
      }
    }

    let refinedLag = chosenLag;
    if (chosenLag - 1 >= minLag && chosenLag + 1 <= maxLag) {
      const left = correlation[chosenLag - 1];
      const centre = correlation[chosenLag];
      const right = correlation[chosenLag + 1];
      const denominator = left - 2 * centre + right;
      if (Number.isFinite(denominator) && denominator !== 0) {
        const delta = (0.5 * (left - right)) / denominator;
        refinedLag = chosenLag + Math.max(-0.5, Math.min(0.5, delta));
      }
    }

    const f0 = sampleRate / refinedLag;
    if (!Number.isFinite(f0) || f0 < MIN_F0_HZ || f0 > MAX_F0_HZ) continue;

    times.push((start + frameSize / 2) / sampleRate);
    hz.push(f0);
  }

  return { times, hz };
}

/**
 * Convert Hz to semitones relative to a reference.
 *
 * `referenceHz` defaults to the median of the voiced values, which is what
 * makes contours comparable across speakers: a typical adult male and adult
 * female differ by 7-12 semitones in absolute Hz, more than a whole T2-T3
 * contrast. Dividing by the speaker's own median removes that level difference
 * while preserving range.
 *
 * Invariance: multiplying every input by a constant leaves the output
 * unchanged (the reference scales with it). Adding a constant *number of
 * semitones* is therefore invisible; adding a constant in **Hz** is not, and
 * should not be expected to be.
 *
 * Non-positive / non-finite values are dropped (they are unvoiced).
 */
export function toSemitones(hz: number[], referenceHz?: number): number[] {
  const voiced = hz.filter((value) => Number.isFinite(value) && value > 0);
  if (voiced.length === 0) return [];

  const reference = referenceHz ?? median(voiced);
  if (!Number.isFinite(reference) || reference <= 0) return [];

  return voiced.map((value) => 12 * Math.log2(value / reference));
}

/**
 * Resample a contour to a fixed number of points with linear interpolation.
 * An empty input yields an empty output (no data, no score).
 */
export function normaliseContour(semitones: number[], points = CONTOUR_POINTS): number[] {
  if (semitones.length === 0) return [];

  const target = Math.max(1, Math.floor(points));
  if (semitones.length === 1) return new Array(target).fill(semitones[0]);
  if (target === 1) return [median(semitones)];

  const out = new Array<number>(target);
  const step = (semitones.length - 1) / (target - 1);
  for (let i = 0; i < target; i++) {
    const position = i * step;
    const low = Math.floor(position);
    const high = Math.min(semitones.length - 1, low + 1);
    const fraction = position - low;
    out[i] = semitones[low] * (1 - fraction) + semitones[high] * fraction;
  }
  return out;
}

/**
 * Classic dynamic time warping with a Sakoe-Chiba band, returning the mean
 * absolute distance along the optimal path ("normalised path cost").
 *
 * The band is +/-20% of the longer contour, widened when the two contours have
 * different lengths so a valid path always exists. Inputs are canonicalised by
 * length before the DP so `dtwDistance(a, b)` and `dtwDistance(b, a)` run the
 * exact same computation and are symmetric to the last bit.
 *
 * Returns 0 for two empty contours and `Infinity` if exactly one is empty or if
 * either contains a non-finite value.
 */
export function dtwDistance(a: number[], b: number[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0 || b.length === 0) return Number.POSITIVE_INFINITY;
  if (!a.every(Number.isFinite) || !b.every(Number.isFinite)) {
    return Number.POSITIVE_INFINITY;
  }

  // Canonical order: the shorter contour is `a`. This guarantees symmetry.
  if (a.length > b.length) {
    const swap = a;
    a = b;
    b = swap;
  }

  const n = a.length;
  const m = b.length;
  const band = Math.max(m - n, Math.ceil(0.2 * Math.max(n, m)));

  const width = m + 1;
  const cost = new Float64Array((n + 1) * width).fill(Number.POSITIVE_INFINITY);
  const steps = new Int32Array((n + 1) * width);
  cost[0] = 0;
  steps[0] = 0;

  for (let i = 1; i <= n; i++) {
    const from = Math.max(1, i - band);
    const to = Math.min(m, i + band);
    for (let j = from; j <= to; j++) {
      const local = Math.abs(a[i - 1] - b[j - 1]);
      const diagonal = cost[(i - 1) * width + (j - 1)];
      const vertical = cost[(i - 1) * width + j];
      const horizontal = cost[i * width + (j - 1)];

      let best = diagonal;
      let bestSteps = steps[(i - 1) * width + (j - 1)];
      if (vertical < best) {
        best = vertical;
        bestSteps = steps[(i - 1) * width + j];
      }
      if (horizontal < best) {
        best = horizontal;
        bestSteps = steps[i * width + (j - 1)];
      }
      if (!Number.isFinite(best)) continue;

      cost[i * width + j] = best + local;
      steps[i * width + j] = bestSteps + 1;
    }
  }

  const totalCost = cost[n * width + m];
  const pathSteps = steps[n * width + m];
  if (!Number.isFinite(totalCost) || pathSteps <= 0) return Number.POSITIVE_INFINITY;
  return totalCost / pathSteps;
}

/**
 * Score one syllable's observed contour against an expected tone.
 *
 * `observed` must already be in speaker-relative semitones (run
 * `toSemitones` first). It is centred on its own median before comparison so a
 * local pitch shift within the utterance does not count as a tone error, then
 * resampled and DTW-aligned against the template.
 *
 * An empty / single-point contour cannot be scored honestly; it returns
 * `verdict: 'wrong'` with `distance: Infinity` so callers can detect it and
 * report "unavailable" instead of showing the learner a failure.
 */
export function scoreTone(
  observed: number[],
  expectedTone: ToneNumber,
): { score: number; distance: number; verdict: ToneVerdict } {
  const clean = observed.filter(Number.isFinite);
  if (clean.length < 2) {
    return { score: 0, distance: Number.POSITIVE_INFINITY, verdict: 'wrong' };
  }

  const centred = clean.map((value) => value - median(clean));
  const learner = normaliseContour(centred, CONTOUR_POINTS);
  const expected = normaliseContour(templateAsSemitones(expectedTone), CONTOUR_POINTS);

  const distance = dtwDistance(learner, expected);
  const verdict: ToneVerdict =
    distance < MATCH_DISTANCE ? 'match' : distance < CLOSE_DISTANCE ? 'close' : 'wrong';

  return { score: distanceToScore(distance), distance, verdict };
}

/**
 * Score a whole utterance by splitting the contour into equal-duration slices
 * (proportional to the syllable count) and scoring each slice.
 *
 * This is a deliberate approximation, not alignment: if the learner pauses
 * between syllables, the slices will not line up with the syllables. Forced
 * alignment is the real fix (see the implementation plan in the research doc).
 * The `note` returned by the caller should say so when this is used in a UI.
 */
export function scoreSequence(
  observed: number[],
  expectedTones: ToneNumber[],
): { perSyllable: SyllableToneScore[]; overall: number } {
  if (expectedTones.length === 0 || observed.length === 0) {
    return { perSyllable: [], overall: 0 };
  }

  const count = expectedTones.length;
  const perSyllable: SyllableToneScore[] = [];

  for (let index = 0; index < count; index++) {
    const start = Math.floor((index * observed.length) / count);
    const end = Math.max(start + 1, Math.floor(((index + 1) * observed.length) / count));
    const slice = observed.slice(start, Math.min(end, observed.length));
    const result = scoreTone(slice, expectedTones[index]);
    perSyllable.push({
      index,
      expectedTone: expectedTones[index],
      score: result.score,
      distance: result.distance,
      verdict: result.verdict,
    });
  }

  const scorable = perSyllable.filter((syllable) => Number.isFinite(syllable.distance));
  const overall =
    scorable.length === 0
      ? 0
      : Math.round(scorable.reduce((sum, syllable) => sum + syllable.score, 0) / scorable.length);

  return { perSyllable, overall };
}

/** Centred, semitone-scaled template for a tone. Exported for diagnostics. */
export function templateAsSemitones(tone: ToneNumber): number[] {
  const template = TONE_TEMPLATES[tone];
  // Centre on the median, matching how `scoreTone` centres the learner's
  // contour. A mean-centre would leave a small constant offset that DTW would
  // count as an error.
  const centre = median(template);
  return template.map((value) => (value - centre) * TEMPLATE_SEMITONE_SCALE);
}

export interface DecodedPcm {
  samples: Float32Array;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  durationMs: number;
}

/**
 * Decode a PCM WAV file to mono float samples. Supports 8/16/24/32-bit integer
 * PCM and 32-bit float PCM (including WAVE_FORMAT_EXTENSIBLE). Returns `null`
 * for anything that is not a WAV we understand, so callers can report
 * "tone scoring unavailable" instead of pretending the samples are audio.
 *
 * No resampling: the returned `sampleRate` is whatever the file declares.
 */
export function decodeWavToMonoFloat32(input: ArrayBuffer | Uint8Array): DecodedPcm | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 44) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );

  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let format = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;

    if (id === 'fmt ' && body + 16 <= view.byteLength) {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bitsPerSample = view.getUint16(body + 14, true);
      // WAVE_FORMAT_EXTENSIBLE: the real format is the first two bytes of the
      // SubFormat GUID at offset 24.
      if (format === 0xfffe && body + 26 <= view.byteLength) {
        format = view.getUint16(body + 24, true);
      }
    } else if (id === 'data') {
      dataStart = body;
      dataLength = Math.min(size, view.byteLength - body);
      break;
    }

    offset = body + size + (size % 2);
  }

  if (dataStart < 0 || channels <= 0 || sampleRate <= 0) return null;
  if (format !== 1 && format !== 3) return null;
  if (![8, 16, 24, 32].includes(bitsPerSample)) return null;
  if (format === 3 && bitsPerSample !== 32) return null;

  const bytesPerSample = bitsPerSample / 8;
  const frameBytes = bytesPerSample * channels;
  if (frameBytes <= 0) return null;

  const frameCount = Math.floor(dataLength / frameBytes);
  if (frameCount <= 0) return null;

  const samples = new Float32Array(frameCount);
  for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      const position = dataStart + (frameIndex * channels + channel) * bytesPerSample;
      sum += readSample(view, position, format, bitsPerSample);
    }
    samples[frameIndex] = sum / channels;
  }

  return {
    samples,
    sampleRate,
    channels,
    bitsPerSample,
    durationMs: (frameCount / sampleRate) * 1000,
  };
}

function readSample(view: DataView, position: number, format: number, bits: number): number {
  if (format === 3) return view.getFloat32(position, true);
  switch (bits) {
    case 8:
      return (view.getUint8(position) - 128) / 128;
    case 16:
      return view.getInt16(position, true) / 32768;
    case 24: {
      const b0 = view.getUint8(position);
      const b1 = view.getUint8(position + 1);
      const b2 = view.getUint8(position + 2);
      let value = b0 | (b1 << 8) | (b2 << 16);
      if (value & 0x800000) value |= ~0xffffff;
      return value / 8388608;
    }
    case 32:
      return view.getInt32(position, true) / 2147483648;
    default:
      return 0;
  }
}

/**
 * Provisional distance -> score mapping. A logistic fitted by eye so that the
 * decision boundaries land near 40 (wrong) and 79 (match). Replace both the
 * coefficients and the boundaries with values calibrated on human ratings.
 */
function distanceToScore(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  const steepness = 2.2;
  const midpoint = 1.4;
  return Math.round(100 / (1 + Math.exp(steepness * (distance - midpoint))));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}
