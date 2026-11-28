/**
 * Scoring the scorer.
 *
 * The pitch scorer already returns a distance to every tone template, so the
 * honest question is not "did it like the learner" but "did it rank the right
 * tone first". That makes a labelled set useful without any human ratings: an
 * item whose label is 3 should have the smallest distance to template 3, and if
 * it does not, the scorer is wrong about something we know the answer to.
 *
 * Two numbers come out of this:
 *
 * - **Agreement** — how often the labelled tone is the nearest template. This is
 *   a discrimination test. It says nothing about whether a human would agree
 *   that a learner *produced* the tone; only a human set can say that.
 * - **False negatives at the threshold** — how often a correctly produced tone
 *   is labelled `wrong` to the learner. This is the number that hurts: a
 *   confidence-destroying false accusation is worse than a missed diagnosis.
 *
 * Both are reported per tier and never pooled, because pooling synthetic and
 * human items would let the easy tier launder the hard one.
 */

import type { GoldenItem, GoldenTier, LabelTone } from "@/lib/eval/golden";
import { scoreSequence, scoreTone } from "@/lib/pronunciation/tone-scorer";
import type { ToneVerdict } from "@/lib/pronunciation/types";

export const TONES: readonly LabelTone[] = [1, 2, 3, 4];

export interface ItemResult {
  id: string;
  text: string;
  pinyin: string;
  tier: GoldenTier;
  /** One tone per syllable, as spoken. */
  labelSequence: LabelTone[];
  /** The sequence the scorer ranks first. */
  predictedSequence: LabelTone[];
  /** Exact sequence match. */
  correct: boolean;
  /** Per-syllable correctness, used for in-context items. */
  positions: boolean[];
  /** First syllable, so the single-tone confusion matrix keeps its meaning. */
  label: LabelTone;
  predicted: LabelTone;
  /** DTW distance to each tone template. */
  distances: Record<LabelTone, number>;
  /** What the scorer would say if it knew the label. */
  scoreAtLabel: number;
  verdictAtLabel: ToneVerdict;
  /**
   * Distance to the nearest *wrong* template minus the distance to the right
   * one. Positive means the ranking was right; the size says how safe the call
   * was. Near zero is a coin flip that happened to land.
   */
  margin: number;
  /** Voiced frames the pitch tracker found. Zero means the clip was unusable. */
  frames: number;
  /** Distance per syllable to the labelled sequence. Empty when unvoiced. */
  syllableDistances: number[];
}

export interface TierReport {
  total: number;
  agreement: number;
  /** Exact-match agreement split by syllable count: 1 is citation, 2+ is context. */
  byLength: Record<number, { total: number; agreement: number }>;
  /** Per-position accuracy across every item, left to right. */
  perPosition: Array<{ support: number; correct: number }>;
  perTone: Record<LabelTone, { support: number; correct: number }>;
  confusion: Record<LabelTone, Record<LabelTone, number>>;
  medianMargin: number;
  /** Correct-label items the scorer calls `wrong`. The costly error. */
  falseNegatives: number;
  /** Wrong-tone templates the scorer calls `match` for this item. */
  falsePositives: number;
}

export interface ToneEvalReport {
  total: number;
  agreement: number;
  tiers: Partial<Record<GoldenTier, TierReport>>;
  confusion: Record<LabelTone, Record<LabelTone, number>>;
  unscorable: string[];
  threshold: { match: number; close: number };
}

/** Every tone sequence of length `count`, in a stable order. */
function sequencesOf(count: number): LabelTone[][] {
  let out: LabelTone[][] = [[]];
  for (let i = 0; i < count; i++) {
    const next: LabelTone[][] = [];
    for (const prefix of out) for (const tone of TONES) next.push([...prefix, tone]);
    out = next;
  }
  return out;
}

/**
 * Score a whole word: the label is a tone *sequence*, and the scorer wins the
 * item when the right sequence has the lowest total distance.
 *
 * Equal-duration syllable slicing is the same approximation `scoreSequence`
 * documents. It is honest for canonical synthetic words, where syllables are
 * even; for a learner who pauses mid-word it is wrong, which is why the UI does
 * not present a verdict for multi-syllable attempts yet.
 */
function evaluateSequences(item: GoldenItem, contour: number[]): ItemResult {
  const labelSequence = item.tones;
  const candidates = sequencesOf(labelSequence.length);

  let best: { sequence: LabelTone[]; cost: number } | null = null;
  let labelCost = Number.POSITIVE_INFINITY;
  let labelDistances: number[] = [];
  let runnerUp = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const { perSyllable } = scoreSequence(contour, candidate);
    const distances = perSyllable.map((syllable) => syllable.distance);
    const cost = distances.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 50), 0);
    const isLabel = candidate.every((tone, index) => tone === labelSequence[index]);
    if (isLabel) {
      labelCost = cost;
      labelDistances = distances;
    }
    if (!best || cost < best.cost) best = { sequence: candidate, cost };
  }

  for (const candidate of candidates) {
    const isLabel = candidate.every((tone, index) => tone === labelSequence[index]);
    if (isLabel) continue;
    const { perSyllable } = scoreSequence(contour, candidate);
    const cost = perSyllable.reduce((sum, syllable) => sum + (Number.isFinite(syllable.distance) ? syllable.distance : 50), 0);
    if (cost < runnerUp) runnerUp = cost;
  }

  const predictedSequence = best?.sequence ?? [...labelSequence];
  const correct = predictedSequence.every((tone, index) => tone === labelSequence[index]);
  const verdicts = labelDistances.map((distance) =>
    distance < 0.8 ? "match" : distance < 1.6 ? "close" : "wrong",
  );

  return {
    id: item.id,
    text: item.text,
    pinyin: item.pinyin,
    tier: item.tier,
    labelSequence,
    predictedSequence,
    correct,
    positions: labelSequence.map((tone, index) => predictedSequence[index] === tone),
    label: labelSequence[0],
    predicted: predictedSequence[0],
    distances: {} as Record<LabelTone, number>,
    scoreAtLabel: 0,
    verdictAtLabel: verdicts.includes("wrong") ? "wrong" : verdicts.includes("close") ? "close" : "match",
    margin: Number.isFinite(runnerUp) && Number.isFinite(labelCost) ? runnerUp - labelCost : 0,
    frames: contour.length,
    syllableDistances: labelDistances,
  };
}

export function evaluateContour(
  item: GoldenItem,
  contour: number[],
): ItemResult {
  if (item.tones.length > 1) return evaluateSequences(item, contour);

  const label = item.tones[0];
  const distances = {} as Record<LabelTone, number>;
  const verdicts = {} as Record<LabelTone, ToneVerdict>;
  const scores = {} as Record<LabelTone, number>;

  for (const tone of TONES) {
    const result = scoreTone(contour, tone);
    distances[tone] = result.distance;
    verdicts[tone] = result.verdict;
    scores[tone] = result.score;
  }

  const ranked = [...TONES].sort((a, b) => distances[a] - distances[b]);
  const predicted = ranked[0];
  const runnerUp = ranked[1];
  const margin = Number.isFinite(distances[runnerUp]) ? distances[runnerUp] - distances[label] : 0;

  return {
    id: item.id,
    text: item.text,
    pinyin: item.pinyin,
    tier: item.tier,
    labelSequence: [label],
    predictedSequence: [predicted],
    positions: [predicted === label],
    label,
    predicted,
    correct: predicted === label,
    distances,
    scoreAtLabel: scores[label],
    verdictAtLabel: verdicts[label],
    margin,
    frames: contour.length,
    syllableDistances: Number.isFinite(distances[label]) ? [distances[label]] : [],
  };
}

function emptyConfusion(): Record<LabelTone, Record<LabelTone, number>> {
  const out = {} as Record<LabelTone, Record<LabelTone, number>>;
  for (const a of TONES) {
    out[a] = { 1: 0, 2: 0, 3: 0, 4: 0 };
  }
  return out;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

function summariseTier(results: ItemResult[], match: number, close: number): TierReport {
  const confusion = emptyConfusion();
  const perTone = {} as TierReport["perTone"];
  for (const tone of TONES) perTone[tone] = { support: 0, correct: 0 };

  let correct = 0;
  let falseNegatives = 0;
  let falsePositives = 0;

  const byLength: TierReport["byLength"] = {};
  const perPositionTotals: Array<{ support: number; correct: number }> = [];

  for (const result of results) {
    // The per-tone confusion matrix only means something when the item has one
    // tone; a word's first syllable is not "the prediction".
    if (result.labelSequence.length === 1) {
      confusion[result.label][result.predicted] += 1;
      perTone[result.label].support += 1;
      if (result.correct) perTone[result.label].correct += 1;
    }

    const length = result.labelSequence.length;
    byLength[length] ??= { total: 0, agreement: 0 };
    byLength[length].total += 1;

    result.positions.forEach((right, index) => {
      perPositionTotals[index] ??= { support: 0, correct: 0 };
      perPositionTotals[index].support += 1;
      if (right) perPositionTotals[index].correct += 1;
    });

    if (result.correct) {
      correct += 1;
      byLength[length].agreement += 1;
    }

    if (result.syllableDistances.some((distance) => Number.isFinite(distance) && distance >= close)) {
      falseNegatives += 1;
    }
    if (result.labelSequence.length === 1) {
      for (const tone of TONES) {
        if (tone === result.label) continue;
        if (result.distances[tone] < match) falsePositives += 1;
      }
    }
  }

  for (const entry of Object.values(byLength)) entry.agreement = entry.total === 0 ? 0 : entry.agreement / entry.total;

  return {
    total: results.length,
    agreement: results.length === 0 ? 0 : correct / results.length,
    byLength,
    perPosition: perPositionTotals,
    perTone,
    confusion,
    medianMargin: median(results.map((result) => result.margin)),
    falseNegatives,
    falsePositives,
  };
}

export function summarise(
  results: ItemResult[],
  options: { match?: number; close?: number } = {},
): ToneEvalReport {
  // The current provisional boundaries, restated here so the report cannot
  // disagree with the scorer without a test failing.
  const match = options.match ?? 0.8;
  const close = options.close ?? 1.6;

  const tiers: Partial<Record<GoldenTier, TierReport>> = {};
  for (const tier of ["synthetic", "human"] as const) {
    const subset = results.filter((result) => result.tier === tier);
    if (subset.length > 0) tiers[tier] = summariseTier(subset, match, close);
  }

  const confusion = emptyConfusion();
  for (const result of results) confusion[result.label][result.predicted] += 1;

  return {
    total: results.length,
    agreement: results.length === 0 ? 0 : results.filter((r) => r.correct).length / results.length,
    tiers,
    confusion,
    unscorable: results.filter((result) => result.frames < 2).map((result) => result.id),
    threshold: { match, close },
  };
}

export interface ThresholdFit {
  match: number;
  close: number;
  /** Balanced accuracy of "is this the labelled tone?" at the fitted match. */
  balancedAccuracy: number;
  /** True positive rate at the fitted match, i.e. correct tones not called wrong. */
  recall: number;
  /** True negative rate, i.e. wrong tones not called right. */
  specificity: number;
  /** How many labelled items change verdict relative to the current thresholds. */
  changed: number;
}

/**
 * Search for boundaries that separate right-tone from wrong-tone distances.
 *
 * Balanced accuracy rather than raw accuracy: the negative class is three times
 * the size of the positive one, so plain accuracy would happily accept a
 * threshold that never says "match".
 *
 * This is a fit to whatever is in the set. On synthetic items that means it is
 * fitting one voice's rendering of canonical tones — reported as a
 * recommendation, never applied silently, and never claimed as human
 * calibration.
 */
export function fitThresholds(results: ItemResult[]): ThresholdFit | null {
  const positive: number[] = [];
  const negative: number[] = [];
  for (const result of results) {
    if (!Number.isFinite(result.distances[result.label])) continue;
    positive.push(result.distances[result.label]);
    for (const tone of TONES) {
      if (tone === result.label) continue;
      if (Number.isFinite(result.distances[tone])) negative.push(result.distances[tone]);
    }
  }
  if (positive.length === 0 || negative.length === 0) return null;

  const candidates: number[] = [];
  for (let value = 0.2; value <= 3.0 + 1e-9; value += 0.05) candidates.push(Math.round(value * 100) / 100);

  let best: ThresholdFit | null = null;
  for (const match of candidates) {
    const tp = positive.filter((distance) => distance < match).length;
    const tn = negative.filter((distance) => distance >= match).length;
    const recall = tp / positive.length;
    const specificity = tn / negative.length;
    const balanced = (recall + specificity) / 2;
    if (!best || balanced > best.balancedAccuracy + 1e-9) {
      best = { match, close: Math.max(match + 0.4, 1.6), balancedAccuracy: balanced, recall, specificity, changed: 0 };
    }
  }
  if (!best) return null;

  // The `close` boundary decides "wrong" versus "close". Fit it above `match`
  // for the same reason.
  let bestClose = best.close;
  let bestCloseScore = -1;
  for (const close of candidates) {
    if (close <= best.match) continue;
    const tp = positive.filter((distance) => distance < close).length;
    const tn = negative.filter((distance) => distance >= close).length;
    const balanced = (tp / positive.length + tn / negative.length) / 2;
    if (balanced > bestCloseScore + 1e-9) {
      bestCloseScore = balanced;
      bestClose = close;
    }
  }

  const changed = results.filter((result) => {
    const current = result.distances[result.label] < 1.6;
    const next = result.distances[result.label] < bestClose;
    return current !== next;
  }).length;

  return { ...best, close: bestClose, changed };
}
