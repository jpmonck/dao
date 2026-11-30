/**
 * Readiness: P(pass the next mock at this band), with its error stated.
 *
 * The model, in full.
 *
 *   A completed mock at a band is one Bernoulli trial: it reached the 60% pass
 *   mark or it did not. The next attempt's pass probability is the posterior
 *   mean of a Beta-Binomial model with a symmetric Beta(3, 3) prior.
 *
 *     P(pass next) = (3 + passes) / (3 + 3 + completed mocks)
 *
 * Assumptions, named because an unstated assumption is how this kind of panel
 * starts lying:
 *
 *   1. Attempts at one band are exchangeable with the next attempt at the same
 *      band. They are not identical — a learner improves — which makes this a
 *      conservative, lagging estimate rather than a forecast of a peak day.
 *   2. The prior is a prior. Beta(3, 3) is centred at 0.50 with the weight of
 *      six pseudo-mocks, so one lucky pass cannot produce a 0.90. It is not
 *      measured from this learner and the UI says so whenever it is the only
 *      thing shown.
 *   3. Bands are not pooled. A pass at HSK 3 is not partial evidence of a pass
 *      at HSK 5; pooling bands would manufacture confidence for the hardest
 *      claim from the easiest one.
 *   4. The score margin is not used in the point estimate. The exam reports a
 *      threshold, not a calibrated ability scale, and inventing a slope between
 *      "share" and "probability" without data would be the confident-looking
 *      number this module exists to avoid.
 *   5. Other evidence (drills, atlas milestones, section scores) is deliberately
 *      excluded. It measures different tasks on different scales; blending it
 *      into a probability without calibration would make the number look more
 *      informed than it is. The panel says this in one line.
 *
 * Calibration is leak-free by construction: before attempt i, the prediction is
 * the posterior mean from the prior and attempts 1..i-1 only. The Brier score is
 * the mean squared error of those predictions against what actually happened;
 * the mean absolute error is the plain-language "off by" figure. The reliability
 * table bins predictions and compares mean prediction with observed pass rate.
 * Below `MIN_CALIBRATION_ATTEMPTS` neither is reported: with a handful of
 * outcomes a Brier score is noise wearing a decimal point.
 *
 * The plan's exit gate is 100 completed mocks. `CALIBRATION_TARGET` is that
 * number, and the label says "uncalibrated: N of 100" until it is reached.
 */
import { attemptsForBand, type ExamAttempt } from "./attempts";

export const PRIOR_ALPHA = 3;
export const PRIOR_BETA = 3;
export const MIN_CALIBRATION_ATTEMPTS = 10;
export const CALIBRATION_TARGET = 100;
export const PRIOR_PROBABILITY = PRIOR_ALPHA / (PRIOR_ALPHA + PRIOR_BETA);

export interface Prediction {
  attemptId: string;
  at: string;
  /** The probability shown before this attempt, from earlier attempts only. */
  probability: number;
  /** 1 for a pass, 0 for a fail. */
  outcome: 0 | 1;
}

export interface ReliabilityBin {
  lower: number;
  upper: number;
  count: number;
  /** Mean probability the panel showed for attempts in this bin. */
  predicted: number;
  /** Pass rate actually observed in this bin. */
  observed: number;
}

export interface CalibrationReport {
  available: boolean;
  /** Completed mocks at this band. */
  considered: number;
  /** The exits gate's target, so the UI can say "N of 100" without inventing it. */
  target: number;
  minAttempts: number;
  brier: number | null;
  meanAbsoluteError: number | null;
  bins: ReliabilityBin[];
  reason: string;
}

export interface ReadinessEstimate {
  band: number;
  attempts: number;
  passes: number;
  failures: number;
  /** Posterior mean, 0–1. */
  probability: number;
  priorProbability: number;
  basis: "prior" | "attempts";
  predictions: Prediction[];
  calibration: CalibrationReport;
  /** "uncalibrated: 7 of 100 completed mocks", or the calibrated form. */
  calibrationLabel: string;
  headline: string;
  /** Plain-language error, suitable for showing a learner. */
  errorSentence: string;
}

export function onlinePredictions(
  attempts: ReadonlyArray<ExamAttempt>,
  band: number,
): Prediction[] {
  let alpha = PRIOR_ALPHA;
  let beta = PRIOR_BETA;
  const predictions: Prediction[] = [];
  for (const attempt of attemptsForBand(attempts, band)) {
    const probability = alpha / (alpha + beta);
    const outcome: 0 | 1 = attempt.score.passed ? 1 : 0;
    predictions.push({
      attemptId: attempt.id,
      at: attempt.finishedAt,
      probability,
      outcome,
    });
    if (outcome === 1) alpha += 1;
    else beta += 1;
  }
  return predictions;
}

export function brierScore(predictions: ReadonlyArray<Prediction>): number | null {
  if (predictions.length === 0) return null;
  const total = predictions.reduce(
    (sum, entry) => sum + (entry.probability - entry.outcome) ** 2,
    0,
  );
  return total / predictions.length;
}

export function meanAbsoluteError(predictions: ReadonlyArray<Prediction>): number | null {
  if (predictions.length === 0) return null;
  const total = predictions.reduce(
    (sum, entry) => sum + Math.abs(entry.probability - entry.outcome),
    0,
  );
  return total / predictions.length;
}

/**
 * Reliability table. Five equal bins; the last includes exactly 1.0. Empty bins
 * are omitted rather than printed as zeroes, because "no prediction has landed
 * here" is not the same claim as "predictions here were perfect".
 */
export function reliabilityBins(predictions: ReadonlyArray<Prediction>): ReliabilityBin[] {
  const buckets = new Map<number, Prediction[]>();
  for (const entry of predictions) {
    const index = Math.min(4, Math.max(0, Math.floor(entry.probability / 0.2)));
    const held = buckets.get(index) ?? [];
    held.push(entry);
    buckets.set(index, held);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, held]) => {
      const lower = index * 0.2;
      const upper = index === 4 ? 1 : (index + 1) * 0.2;
      return {
        lower,
        upper,
        count: held.length,
        predicted: held.reduce((sum, entry) => sum + entry.probability, 0) / held.length,
        observed: held.reduce((sum, entry) => sum + entry.outcome, 0) / held.length,
      };
    });
}

export function calibrate(
  predictions: ReadonlyArray<Prediction>,
  considered: number = predictions.length,
): CalibrationReport {
  const available = considered >= MIN_CALIBRATION_ATTEMPTS;
  const reason =
    considered === 0
      ? "No completed mocks at this band yet, so there is nothing to calibrate."
      : considered < MIN_CALIBRATION_ATTEMPTS
        ? `Only ${considered} completed mock${considered === 1 ? "" : "s"} at this band; a Brier score needs ${MIN_CALIBRATION_ATTEMPTS}. The prior is still doing most of the work.`
        : `Computed from ${considered} completed mocks at this band. The plan's exit gate is ${CALIBRATION_TARGET}.`;
  return {
    available,
    considered,
    target: CALIBRATION_TARGET,
    minAttempts: MIN_CALIBRATION_ATTEMPTS,
    brier: available ? brierScore(predictions) : null,
    meanAbsoluteError: available ? meanAbsoluteError(predictions) : null,
    bins: available ? reliabilityBins(predictions) : [],
    reason,
  };
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function estimateReadiness(
  attempts: ReadonlyArray<ExamAttempt>,
  band: number,
): ReadinessEstimate {
  const rows = attemptsForBand(attempts, band);
  const predictions = onlinePredictions(attempts, band);
  const passes = rows.filter((attempt) => attempt.score.passed).length;
  const failures = rows.length - passes;
  const probability = (PRIOR_ALPHA + passes) / (PRIOR_ALPHA + PRIOR_BETA + rows.length);
  const calibration = calibrate(predictions, rows.length);
  const calibrationLabel =
    rows.length >= CALIBRATION_TARGET
      ? `calibrated: ${rows.length} completed mocks (target ${CALIBRATION_TARGET})`
      : `uncalibrated: ${rows.length} of ${CALIBRATION_TARGET} completed mocks`;

  const headline =
    rows.length === 0
      ? `No completed HSK ${band} mock yet. ${percent(probability)} is the prior, not a measurement.`
      : `The next HSK ${band} mock is estimated at ${percent(
          probability,
        )} to reach the 60% pass mark, from ${rows.length} completed mock${rows.length === 1 ? "" : "s"}. This is a posterior, not a promise.`;

  const errorSentence =
    rows.length === 0
      ? "No error can be stated yet, because no mock has been sat at this band. The prior is 0.50 by construction."
      : calibration.available && calibration.meanAbsoluteError !== null && calibration.brier !== null
        ? `Across ${rows.length} attempts, the probability shown before each attempt was off by ${calibration.meanAbsoluteError.toFixed(
            2,
          )} on average. Brier score ${calibration.brier.toFixed(
            3,
          )} (0 is perfect; always saying 50% scores 0.25).`
        : `The error is not measurable yet: ${rows.length} of ${CALIBRATION_TARGET} completed mocks. Fewer than ${MIN_CALIBRATION_ATTEMPTS} cannot produce a Brier score that means anything, so treat this as the prior updated by ${rows.length} outcome${
            rows.length === 1 ? "" : "s"
          }.`;

  return {
    band,
    attempts: rows.length,
    passes,
    failures,
    probability,
    priorProbability: PRIOR_PROBABILITY,
    basis: rows.length === 0 ? "prior" : "attempts",
    predictions,
    calibration,
    calibrationLabel,
    headline,
    errorSentence,
  };
}
