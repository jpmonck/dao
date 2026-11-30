import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ExamAttempt } from '@/lib/exam/attempts';
import {
  brierScore,
  calibrate,
  CALIBRATION_TARGET,
  estimateReadiness,
  meanAbsoluteError,
  MIN_CALIBRATION_ATTEMPTS,
  onlinePredictions,
  PRIOR_ALPHA,
  PRIOR_BETA,
  PRIOR_PROBABILITY,
  reliabilityBins,
} from '@/lib/exam/readiness';

/**
 * Readiness, checked against arithmetic rather than a vibe.
 *
 * The fixture is three attempts: fail, pass, pass. Every prediction in it is
 * hand-computed below, including the prior updating after each outcome. If the
 * model, the leak-free ordering or the Brier formula changes, this fails with
 * the expected fraction in the message.
 */

function attempt(
  id: string,
  band: number,
  passed: boolean,
  day: number,
): ExamAttempt {
  const at = new Date(Date.UTC(2026, 0, day, 12)).toISOString();
  return {
    id,
    paperId: `hsk${band}-mock-a`,
    band,
    label: `HSK ${band}`,
    startedAt: at,
    finishedAt: at,
    score: {
      points: passed ? 12 : 5,
      maxPoints: 18,
      share: passed ? 12 / 18 : 5 / 18,
      passShare: 0.6,
      passed,
    },
    sections: [
      { kind: 'listening', label: 'Listening', correct: passed ? 8 : 3, total: 9, share: passed ? 8 / 9 : 1 / 3, secondsUsed: 300 },
      { kind: 'reading', label: 'Reading', correct: passed ? 4 : 2, total: 9, share: passed ? 4 / 9 : 2 / 9, secondsUsed: 500 },
    ],
    seconds: 800,
    items: [
      {
        id: `${id}.l.01`,
        kind: 'choice',
        section: 'listening',
        correct: passed,
        given: '0',
        expected: 'a',
      },
    ],
  };
}

const three = [
  attempt('one', 4, false, 1),
  attempt('two', 4, true, 2),
  attempt('three', 4, true, 3),
];

describe('readiness model', () => {
  it('shows the prior, not a measurement, before any attempt', () => {
    const estimate = estimateReadiness([], 4);
    assert.equal(estimate.probability, PRIOR_PROBABILITY);
    assert.equal(estimate.basis, 'prior');
    assert.equal(estimate.attempts, 0);
    assert.equal(estimate.calibration.available, false);
    assert.equal(estimate.calibrationLabel, `uncalibrated: 0 of ${CALIBRATION_TARGET} completed mocks`);
    assert.match(estimate.headline, /prior/i);
    assert.match(estimate.errorSentence, /No error can be stated yet/);
  });

  it('updates honestly after one pass and after one fail', () => {
    const pass = estimateReadiness([attempt('p', 3, true, 1)], 3);
    assert.equal(pass.probability, (PRIOR_ALPHA + 1) / (PRIOR_ALPHA + PRIOR_BETA + 1));
    assert.equal(pass.basis, 'attempts');
    assert.equal(pass.calibration.available, false);
    assert.equal(pass.calibrationLabel, `uncalibrated: 1 of ${CALIBRATION_TARGET} completed mocks`);
    assert.match(pass.errorSentence, /not measurable yet: 1 of 100/);

    const fail = estimateReadiness([attempt('f', 3, false, 1)], 3);
    assert.equal(fail.probability, PRIOR_ALPHA / (PRIOR_ALPHA + PRIOR_BETA + 1));
  });

  it('does not pool attempts across bands', () => {
    const bandThree = [attempt('three-a', 3, true, 1)];
    const bandFour = [attempt('four-a', 4, false, 2)];
    assert.equal(estimateReadiness([...bandThree, ...bandFour], 3).attempts, 1);
    assert.equal(estimateReadiness([...bandThree, ...bandFour], 4).attempts, 1);
    assert.equal(estimateReadiness([...bandThree, ...bandFour], 5).attempts, 0);
  });

  it('predicts each attempt from earlier attempts only', () => {
    const predictions = onlinePredictions(three, 4);
    assert.deepEqual(
      predictions.map((entry) => entry.outcome),
      [0, 1, 1],
    );
    assert.equal(predictions[0]!.probability, 3 / 6);
    assert.equal(predictions[1]!.probability, 3 / 7);
    assert.equal(predictions[2]!.probability, 4 / 8);
  });

  it('matches a hand-computed Brier score for fail, pass, pass', () => {
    const predictions = onlinePredictions(three, 4);
    // (0.5 - 0)^2 + (3/7 - 1)^2 + (0.5 - 1)^2, divided by 3.
    const expected = (0.25 + (4 / 7) ** 2 + 0.25) / 3;
    assert.ok(Math.abs((brierScore(predictions) ?? 0) - expected) < 1e-12);
    // (0.5 + 4/7 + 0.5) / 3.
    assert.ok(Math.abs((meanAbsoluteError(predictions) ?? 0) - 1.5714285714285714 / 3) < 1e-12);
  });

  it('bins predictions by the probability shown, not by the outcome', () => {
    const bins = reliabilityBins(onlinePredictions(three, 4));
    assert.equal(bins.length, 1);
    assert.equal(bins[0]!.lower, 0.4);
    assert.ok(Math.abs(bins[0]!.upper - 0.6) < 1e-12);
    assert.equal(bins[0]!.count, 3);
    assert.ok(Math.abs(bins[0]!.predicted - (0.5 + 3 / 7 + 0.5) / 3) < 1e-12);
    assert.ok(Math.abs(bins[0]!.observed - 2 / 3) < 1e-12);
  });

  it('withholds calibration until there are enough outcomes to mean something', () => {
    assert.equal(calibrate([], 0).available, false);
    assert.equal(calibrate([], 1).available, false);
    assert.equal(calibrate([], MIN_CALIBRATION_ATTEMPTS - 1).available, false);
    const tenPredictions = Array.from({ length: MIN_CALIBRATION_ATTEMPTS }, (_, index) => ({
      attemptId: `p-${index}`,
      at: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
      probability: 0.5,
      outcome: (index % 2) as 0 | 1,
    }));
    const enough = calibrate(tenPredictions, MIN_CALIBRATION_ATTEMPTS);
    assert.equal(enough.available, true);
    assert.notEqual(enough.brier, null);
    assert.notEqual(enough.meanAbsoluteError, null);
    assert.equal(enough.bins.length, 1);
  });

  it('is calibrated-looking only at the plan target, and still states its error', () => {
    const many = Array.from({ length: CALIBRATION_TARGET }, (_, index) =>
      attempt(`attempt-${index}`, 4, index % 2 === 0, 1 + (index % 27)),
    );
    const estimate = estimateReadiness(many, 4);
    assert.equal(estimate.attempts, CALIBRATION_TARGET);
    assert.equal(estimate.calibrationLabel, `calibrated: ${CALIBRATION_TARGET} completed mocks (target ${CALIBRATION_TARGET})`);
    assert.equal(estimate.calibration.available, true);
    assert.ok(estimate.errorSentence.includes('off by'));
    assert.ok(estimate.errorSentence.includes('Brier score'));
  });

  it('prints N of the real target below it, never a rounded-up claim', () => {
    for (const n of [1, 9, 10, 99]) {
      const rows = Array.from({ length: n }, (_, index) =>
        attempt(`a-${n}-${index}`, 6, index % 3 === 0, 1 + (index % 27)),
      );
      const estimate = estimateReadiness(rows, 6);
      assert.equal(estimate.calibrationLabel, `uncalibrated: ${n} of ${CALIBRATION_TARGET} completed mocks`);
    }
  });
});
