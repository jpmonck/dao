/**
 * FSRS v5 tests.
 *
 * Run with: npx tsx --test lib/spaced-repetition/fsrs.test.ts
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyFuzz,
  createEmptyCard,
  nextInterval,
  retrievability,
  review,
  schedule,
  type FsrsCard,
  type Rating,
} from './fsrs';

const T0 = new Date('2026-01-01T00:00:00.000Z');
const DAY = 86_400_000;

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY);
}

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

function snapshot(card: FsrsCard) {
  return {
    due: card.due.getTime(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsedDays,
    scheduledDays: card.scheduledDays,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.lastReview ? card.lastReview.getTime() : null,
  };
}

/** Review a card at its due date, returning the new card. */
function reviewAtDue(card: FsrsCard, rating: Rating): FsrsCard {
  return schedule(card, rating, card.due).card;
}

test('createEmptyCard produces an unseen card due immediately', () => {
  const card = createEmptyCard(T0);

  assert.equal(card.state, 'new');
  assert.equal(card.reps, 0);
  assert.equal(card.lapses, 0);
  assert.equal(card.stability, 0);
  assert.equal(card.difficulty, 0);
  assert.equal(card.elapsedDays, 0);
  assert.equal(card.scheduledDays, 0);
  assert.equal(card.lastReview, null);
  assert.equal(card.due.getTime(), T0.getTime());
});

test('new card rated Good graduates to review in the future', () => {
  const result = schedule(createEmptyCard(T0), 3, T0);

  assert.equal(result.card.state, 'review');
  assert.ok(result.card.due.getTime() > T0.getTime());
  assert.equal(result.intervalDays, 1);
  assert.equal(result.card.scheduledDays, 1);
  assert.equal(result.card.reps, 1);
  assert.ok(result.card.stability > 0);
  assert.ok(result.card.difficulty >= 1 && result.card.difficulty <= 10);
  assert.equal(result.card.lastReview?.getTime(), T0.getTime());
});

test('new card rated Again stays in learning with a short interval', () => {
  const result = schedule(createEmptyCard(T0), 1, T0);

  assert.equal(result.card.state, 'learning');
  assert.ok(result.intervalDays < 1);
  assert.equal(result.card.scheduledDays, 0);
  assert.equal(result.card.due.getTime(), addMinutes(T0, 1).getTime());
  assert.equal(result.card.lapses, 0);
  assert.equal(result.card.reps, 1);
});

test('new card rated Hard uses the 10 minute learning step', () => {
  const result = schedule(createEmptyCard(T0), 2, T0);

  assert.equal(result.card.state, 'learning');
  assert.equal(result.card.due.getTime(), addMinutes(T0, 10).getTime());
});

test('learning Good advances from 1 minute to 10 minutes, then graduates', () => {
  const first = schedule(createEmptyCard(T0), 1, T0).card;
  assert.equal(first.state, 'learning');

  const second = schedule(first, 3, first.due);
  assert.equal(second.card.state, 'learning');
  assert.equal(second.card.due.getTime(), addMinutes(first.due, 10).getTime());

  const third = schedule(second.card, 3, second.card.due);
  assert.equal(third.card.state, 'review');
  assert.equal(third.intervalDays, 1);
});

test('four consecutive Good ratings produce increasing intervals', () => {
  let card = createEmptyCard(T0);
  const intervals: number[] = [];

  for (let i = 0; i < 4; i++) {
    const result = schedule(card, 3, card.due);
    intervals.push(result.intervalDays);
    card = result.card;
  }

  assert.equal(intervals.length, 4);
  for (let i = 1; i < intervals.length; i++) {
    assert.ok(
      intervals[i] > intervals[i - 1],
      `interval ${intervals[i]} should exceed ${intervals[i - 1]} (${intervals.join(', ')})`,
    );
  }
});

test('forgetting a mature card lowers stability and increments lapses', () => {
  let card = createEmptyCard(T0);
  for (let i = 0; i < 4; i++) {
    card = reviewAtDue(card, 3);
  }

  assert.equal(card.state, 'review');
  assert.ok(card.stability > 10, `expected a mature stability, got ${card.stability}`);

  const stabilityBefore = card.stability;
  const lapsesBefore = card.lapses;

  const result = schedule(card, 1, card.due);

  assert.equal(result.card.state, 'relearning');
  assert.ok(result.card.stability < stabilityBefore);
  assert.equal(result.card.lapses, lapsesBefore + 1);
  assert.ok(result.intervalDays < 1);
  assert.equal(result.card.due.getTime(), addMinutes(card.due, 10).getTime());
});

test('relearning Good returns the card to review with at least a day', () => {
  let card = createEmptyCard(T0);
  for (let i = 0; i < 3; i++) {
    card = reviewAtDue(card, 3);
  }
  const lapsed = schedule(card, 1, card.due).card;
  assert.equal(lapsed.state, 'relearning');

  const recovered = schedule(lapsed, 3, lapsed.due);
  assert.equal(recovered.card.state, 'review');
  assert.ok(recovered.intervalDays >= 1);
});

test('retrievability decreases with time and is ~0.9 at the scheduled interval', () => {
  // Two Good reviews schedule a card at its own stability, so recall at the
  // due date should land on the desired retention (0.9).
  let card = schedule(createEmptyCard(T0), 3, T0).card;
  card = schedule(card, 3, card.due).card;

  const atReview = retrievability(card, card.lastReview as Date);
  const midway = retrievability(card, addDays(card.lastReview as Date, 2));
  const atDue = retrievability(card, card.due);
  const wellPastDue = retrievability(card, addDays(card.due, 60));

  assert.equal(atReview, 1);
  assert.ok(midway < atReview);
  assert.ok(atDue < midway);
  assert.ok(wellPastDue < atDue);
  assert.ok(
    Math.abs(atDue - 0.9) < 0.02,
    `retrievability at due should be ~0.9, got ${atDue}`,
  );
});

test('difficulty stays within [1, 10] across 100 deterministic reviews', () => {
  let card = createEmptyCard(T0);
  let now = T0;
  let seed = 123_456_789;
  const nextSeed = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed;
  };

  for (let i = 0; i < 100; i++) {
    const rating = (1 + (nextSeed() % 4)) as Rating;
    const result = schedule(card, rating, now);

    card = result.card;
    assert.ok(
      card.difficulty >= 1 && card.difficulty <= 10,
      `difficulty out of range at step ${i}: ${card.difficulty}`,
    );
    assert.ok(
      Number.isFinite(card.stability) && card.stability > 0,
      `stability invalid at step ${i}: ${card.stability}`,
    );
    assert.ok(Number.isFinite(result.intervalDays) && result.intervalDays > 0);
    assert.equal(card.reps, i + 1);

    now = new Date(Math.max(card.due.getTime(), now.getTime() + 60_000));
  }
});

test('backdated reviews never produce negative elapsed days', () => {
  const card = schedule(createEmptyCard(T0), 3, T0).card;
  const backdated = addDays(T0, -10);

  const result = schedule(card, 3, backdated);

  assert.equal(result.card.elapsedDays, 0);
  assert.ok(result.card.elapsedDays >= 0);
  assert.ok(Number.isFinite(result.intervalDays));
  assert.ok(result.intervalDays >= 1);
  assert.ok(Number.isFinite(result.card.stability) && result.card.stability > 0);
});

test('nextInterval previews all four ratings without mutating the card', () => {
  let card = schedule(createEmptyCard(T0), 3, T0).card;
  card = schedule(card, 3, card.due).card;
  const before = snapshot(card);

  const preview = nextInterval(card, card.due);

  assert.deepEqual(snapshot(card), before);
  assert.deepEqual(
    Object.keys(preview).sort(),
    ['1', '2', '3', '4'],
  );

  for (const rating of [1, 2, 3, 4] as Rating[]) {
    const entry = preview[rating];
    assert.equal(entry.rating, rating);
    assert.ok(entry.due instanceof Date);
    assert.ok(Number.isFinite(entry.intervalDays));
    assert.ok(Number.isFinite(entry.intervalMinutes));
    assert.ok(entry.due.getTime() > (card.lastReview as Date).getTime());
  }

  assert.ok(preview[1].intervalDays < 1);
  assert.ok(preview[1].intervalDays < preview[2].intervalDays);
  assert.ok(preview[2].intervalDays < preview[3].intervalDays);
  assert.ok(preview[3].intervalDays < preview[4].intervalDays);
});

test('maximum interval is enforced', () => {
  const mature: FsrsCard = {
    ...createEmptyCard(T0),
    state: 'review',
    stability: 10_000_000,
    difficulty: 5,
    elapsedDays: 1,
    scheduledDays: 1,
    reps: 10,
    lastReview: T0,
    due: addDays(T0, 1),
  };

  const capped = schedule(mature, 3, addDays(T0, 1), { maximumInterval: 365 });
  assert.ok(capped.intervalDays <= 365);
  assert.equal(capped.intervalDays, 365);
  assert.ok(capped.card.due.getTime() <= addDays(T0, 1 + 365).getTime());

  const defaultCapped = schedule(mature, 3, addDays(T0, 1));
  assert.ok(defaultCapped.intervalDays <= 36_500);
});

test('applyFuzz is deterministic, bounded and respects the disabled flag', () => {
  assert.equal(applyFuzz(10, false), 10);
  assert.equal(applyFuzz(1, true), 1);

  for (const days of [2, 3, 5, 10, 19, 25, 29, 30, 100]) {
    const fuzzed = applyFuzz(days, true);
    assert.ok(Number.isFinite(fuzzed));
    assert.ok(fuzzed >= 1);
    assert.ok(Math.abs(fuzzed - days) <= Math.max(1, days * 0.15));
    assert.equal(applyFuzz(days, true), fuzzed);
  }
});

test('review() returns an audit log and leaves the input card unchanged', () => {
  const card = createEmptyCard(T0);
  const before = snapshot(card);

  const info = review(card, 3, T0);

  assert.deepEqual(snapshot(card), before);
  assert.equal(info.reviewLog.rating, 3);
  assert.equal(info.reviewLog.state, 'new');
  assert.equal(info.reviewLog.due.getTime(), T0.getTime());
  assert.equal(info.reviewLog.elapsedDays, 0);
  assert.equal(info.reviewLog.review.getTime(), T0.getTime());
  assert.equal(info.card.state, 'review');
});

test('NaN and zero stability inputs are guarded', () => {
  const broken: FsrsCard = {
    ...createEmptyCard(T0),
    state: 'review',
    stability: Number.NaN,
    difficulty: Number.NaN,
    reps: 3,
    lastReview: T0,
    scheduledDays: 1,
    due: addDays(T0, 1),
  };

  const result = schedule(broken, 3, addDays(T0, 1));

  assert.ok(Number.isFinite(result.card.stability) && result.card.stability > 0);
  assert.ok(result.card.difficulty >= 1 && result.card.difficulty <= 10);
  assert.ok(Number.isFinite(result.intervalDays) && result.intervalDays >= 1);
  assert.ok(Number.isFinite(result.card.due.getTime()));
  assert.ok(Number.isFinite(result.retrievability));
});

test('invalid ratings are rejected', () => {
  assert.throws(
    () => schedule(createEmptyCard(T0), 5 as Rating, T0),
    RangeError,
  );
  assert.throws(
    () => schedule(createEmptyCard(T0), 0 as Rating, T0),
    RangeError,
  );
});
