/**
 * FSRS v5 (Free Spaced Repetition Scheduler) — pure, database-free implementation.
 *
 * Reference model (FSRS-5, 19 parameters):
 *
 *   R(t, S)   = (1 + FACTOR * t / S) ^ DECAY        DECAY = -0.5, FACTOR = 19/81
 *   S0(G)     = w[G - 1]
 *   D0(G)     = clip(w4 - (G - 3) * w5, 1, 10)
 *   D'        = w7 * D0(4) + (1 - w7) * (D - w6 * (G - 3)), clipped to [1, 10]
 *   S'_recall = S * (1 + e^w8 * (11 - D) * S^-w9 * (e^(w10 * (1 - R)) - 1)
 *                        * hardPenalty * easyBonus)
 *   S'_forget = w11 * D^-w12 * ((S + 1)^w13 - 1) * e^(w14 * (1 - R))
 *   S'_short  = S * e^(w17 * (G - 3 + w18))         same-day / short-term reviews
 *
 * Every exported function is pure. Time is always supplied by the caller; this
 * module never reads the wall clock on its own (beyond the optional `now`
 * default used for convenience).
 */

/** Review rating: 1 = Again, 2 = Hard, 3 = Good, 4 = Easy. */
export type Rating = 1 | 2 | 3 | 4;

/** Lifecycle state of a card. Mirrors `hsk_item_progress.state`. */
export type CardState = 'new' | 'learning' | 'review' | 'relearning';

/**
 * A single schedulable card.
 *
 * `elapsedDays` is the integer number of days between `lastReview` and the
 * review that produced this card (clamped to >= 0). `scheduledDays` is the
 * integer interval assigned at scheduling time (0 for sub-day learning steps).
 */
export interface FsrsCard {
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: CardState;
  lastReview: Date | null;
}

/** Audit record describing the review that produced a new card. */
export interface ReviewLog {
  rating: Rating;
  /** Card state *before* the review. */
  state: CardState;
  /** Due date *before* the review. */
  due: Date;
  /** Stability *before* the review. */
  stability: number;
  /** Difficulty *before* the review. */
  difficulty: number;
  /** Whole days elapsed since the previous review (clamped to >= 0). */
  elapsedDays: number;
  /** Interval (in days) that was assigned by the previous review. */
  scheduledDays: number;
  /** Timestamp of this review. */
  review: Date;
}

export interface SchedulingInfo {
  card: FsrsCard;
  reviewLog: ReviewLog;
}

/** Result of `schedule()`. */
export interface ScheduleResult {
  card: FsrsCard;
  /** Interval until the next review, in days (fractional for sub-day steps). */
  intervalDays: number;
  /** Retrievability at the moment of the review (1 for brand-new cards). */
  retrievability: number;
}

/** One entry of the `nextInterval()` preview. */
export interface IntervalPreview {
  rating: Rating;
  label: 'Again' | 'Hard' | 'Good' | 'Easy';
  /** Interval until the next review, in days (fractional for sub-day steps). */
  intervalDays: number;
  /** Same interval expressed in minutes (rounded). */
  intervalMinutes: number;
  due: Date;
  state: CardState;
  stability: number;
  difficulty: number;
  /** Retrievability at the preview time. */
  retrievability: number;
}

export interface SchedulerOptions {
  /** Target recall probability; FSRS-5 accepts 0.7 .. 0.99. Default 0.9. */
  desiredRetention?: number;
  /** Hard cap on the next interval, in days. Default 36500. */
  maximumInterval?: number;
  /** Apply deterministic interval fuzzing to day-level intervals. Default false. */
  enableFuzz?: boolean;
  /** Override the 19 FSRS weights (advanced). */
  weights?: readonly number[];
}

/** FSRS-5 memory decay exponent. */
export const DECAY = -0.5;
/** FSRS-5 stability factor, derived so that R(S, S) = 0.9. */
export const FACTOR = 19 / 81;

export const DEFAULT_WEIGHTS: readonly number[] = [
  0.40255, 1.18385, 3.173, 15.69105, // w0..w3  initial stability per rating
  7.1949, 0.5345, 1.4604, 0.0046, //    w4..w7  initial difficulty / difficulty update
  1.54575, 0.1192, 1.01925, //          w8..w10 stability after recall
  1.9395, 0.11, 0.29605, 2.2698, //     w11..w14 stability after forget
  0.2315, 2.9898, //                    w15..w16 hard penalty / easy bonus
  0.51655, 0.6621, //                   w17..w18 short-term stability
];

export const DEFAULT_DESIRED_RETENTION = 0.9;
export const DEFAULT_MAXIMUM_INTERVAL = 36500;
/** Learning steps (minutes) for new / learning cards. */
export const LEARNING_STEPS_MINUTES: readonly number[] = [1, 10];
/** Relearning step (minutes) after a lapse. */
export const RELEARNING_STEP_MINUTES = 10;
/** Interval (days) at which a card graduates from learning. */
export const GRADUATING_INTERVAL_DAYS = 1;

const MS_PER_DAY = 86_400_000;
const MINUTES_PER_DAY = 1_440;
const MIN_STABILITY = 0.01;
const MAX_STABILITY = 1_000_000;
const RATING_VALUES: readonly Rating[] = [1, 2, 3, 4];
const RATING_LABELS: Record<Rating, IntervalPreview['label']> = {
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy',
};

interface ResolvedOptions {
  desiredRetention: number;
  maximumInterval: number;
  enableFuzz: boolean;
  weights: readonly number[];
}

interface ComputedReview {
  card: FsrsCard;
  intervalDays: number;
  retrievability: number;
}

// ---------------------------------------------------------------------------
// Small numeric / date helpers
// ---------------------------------------------------------------------------

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isRating(value: unknown): value is Rating {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isCardState(value: unknown): value is CardState {
  return (
    value === 'new' ||
    value === 'learning' ||
    value === 'review' ||
    value === 'relearning'
  );
}

/** Throws for invalid dates instead of silently producing NaN timestamps. */
function requireTime(date: Date, name: string): number {
  if (!(date instanceof Date)) {
    throw new TypeError(`${name} must be a Date instance`);
  }
  const ms = date.getTime();
  if (!Number.isFinite(ms)) {
    throw new RangeError(`${name} must be a valid Date`);
  }
  return ms;
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function clampStability(stability: number): number {
  if (!Number.isFinite(stability) || stability <= 0) return MIN_STABILITY;
  return Math.min(stability, MAX_STABILITY);
}

function clampDifficulty(difficulty: number): number {
  if (!Number.isFinite(difficulty)) return 1;
  return clamp(difficulty, 1, 10);
}

function resolveOptions(options?: SchedulerOptions): ResolvedOptions {
  const retention = options?.desiredRetention;
  const desiredRetention =
    typeof retention === 'number' && Number.isFinite(retention)
      ? clamp(retention, 0.7, 0.99)
      : DEFAULT_DESIRED_RETENTION;

  const maximum = options?.maximumInterval;
  const maximumInterval =
    typeof maximum === 'number' && Number.isFinite(maximum)
      ? Math.max(1, Math.floor(maximum))
      : DEFAULT_MAXIMUM_INTERVAL;

  const weights =
    options?.weights &&
    options.weights.length >= DEFAULT_WEIGHTS.length &&
    options.weights.every((w) => typeof w === 'number' && Number.isFinite(w))
      ? options.weights
      : DEFAULT_WEIGHTS;

  return {
    desiredRetention,
    maximumInterval,
    enableFuzz: options?.enableFuzz === true,
    weights,
  };
}

// ---------------------------------------------------------------------------
// Core FSRS formulas
// ---------------------------------------------------------------------------

/** R(t, S) = (1 + FACTOR * t / S) ^ DECAY. */
function retrievabilityAt(elapsedDays: number, stability: number): number {
  const t = Number.isFinite(elapsedDays) ? Math.max(0, elapsedDays) : 0;
  const s = clampStability(stability);
  const base = 1 + (FACTOR * t) / s;
  const value = Math.pow(base, DECAY);
  if (!Number.isFinite(value)) return 0;
  return clamp(value, 0, 1);
}

function initStability(rating: Rating, weights: readonly number[]): number {
  return clampStability(weights[rating - 1]);
}

/** D0(G) = clip(w4 - (G - 3) * w5, 1, 10). */
function initDifficulty(rating: Rating, weights: readonly number[]): number {
  return clampDifficulty(weights[4] - (rating - 3) * weights[5]);
}

/**
 * D' = w7 * D0(4) + (1 - w7) * (D - w6 * (G - 3)), clipped to [1, 10].
 * D0(4) = w4 - w5.
 */
function computeNextDifficulty(
  difficulty: number,
  rating: Rating,
  weights: readonly number[],
): number {
  const previous = clampDifficulty(difficulty);
  const delta = previous - weights[6] * (rating - 3);
  const target = weights[4] - weights[5];
  const meanReversion = weights[7];
  return clampDifficulty(meanReversion * target + (1 - meanReversion) * delta);
}

/** Stability after a successful (Hard/Good/Easy) review. */
function computeRecallStability(
  difficulty: number,
  stability: number,
  recallProbability: number,
  rating: Rating,
  weights: readonly number[],
): number {
  const s = clampStability(stability);
  const d = clampDifficulty(difficulty);
  const r = clamp(
    Number.isFinite(recallProbability) ? recallProbability : 0.9,
    0,
    1,
  );

  const hardPenalty = rating === 2 ? weights[15] : 1;
  const easyBonus = rating === 4 ? weights[16] : 1;

  const gain =
    Math.exp(weights[8]) *
    (11 - d) *
    Math.pow(s, -weights[9]) *
    (Math.exp(weights[10] * (1 - r)) - 1) *
    hardPenalty *
    easyBonus;

  const next = s * (1 + gain);
  return clampStability(next);
}

/** Stability after forgetting: S_f = w11 * D^-w12 * ((S+1)^w13 - 1) * e^(w14*(1-R)). */
function computeForgetStability(
  difficulty: number,
  stability: number,
  recallProbability: number,
  weights: readonly number[],
): number {
  const s = clampStability(stability);
  const d = clampDifficulty(difficulty);
  const r = clamp(
    Number.isFinite(recallProbability) ? recallProbability : 0.9,
    0,
    1,
  );

  const next =
    weights[11] *
    Math.pow(d, -weights[12]) *
    (Math.pow(s + 1, weights[13]) - 1) *
    Math.exp(weights[14] * (1 - r));

  return clampStability(next);
}

/** Same-day / short-term stability: S' = S * e^(w17 * (G - 3 + w18)). */
function shortTermStability(
  stability: number,
  rating: Rating,
  weights: readonly number[],
): number {
  const s = clampStability(stability);
  const next = s * Math.exp(weights[17] * (rating - 3 + weights[18]));
  return clampStability(next);
}

/** Convert a stability into the interval that hits the desired retention. */
function stabilityToInterval(
  stability: number,
  options: ResolvedOptions,
): number {
  const s = clampStability(stability);
  const r = options.desiredRetention;
  // t = S / FACTOR * (r^(1/DECAY) - 1)
  const raw = (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  return clamp(Math.round(raw), 1, options.maximumInterval);
}

/**
 * Infer the current learning-step index from the interval the previous review
 * assigned. `FsrsCard` intentionally has no extra field, so the step is encoded
 * by the (lastReview -> due) gap: 1 minute = step 0, 10 minutes = step 1.
 */
function learningStep(card: FsrsCard): number {
  const last = card.lastReview;
  if (!last || !(last instanceof Date) || !(card.due instanceof Date)) return 0;
  const lastMs = last.getTime();
  const dueMs = card.due.getTime();
  if (!Number.isFinite(lastMs) || !Number.isFinite(dueMs)) return 0;
  const minutes = (dueMs - lastMs) / 60_000;
  if (!Number.isFinite(minutes) || minutes <= 5) return 0;
  return 1;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Create a brand-new, never-reviewed card that is due immediately. */
export function createEmptyCard(now: Date = new Date()): FsrsCard {
  const nowMs = requireTime(now, 'now');
  return {
    due: new Date(nowMs),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: 'new',
    lastReview: null,
  };
}

/** Current recall probability of a card at `now` (1 for unseen cards). */
export function retrievability(
  card: FsrsCard,
  now: Date = new Date(),
): number {
  const nowMs = requireTime(now, 'now');
  if (!card || card.state === 'new' || !(card.lastReview instanceof Date)) {
    return 1;
  }
  const lastMs = card.lastReview.getTime();
  if (!Number.isFinite(lastMs)) return 1;

  const stability = Number.isFinite(card.stability) ? card.stability : 0;
  if (stability <= 0) {
    return card.state === 'review' || card.state === 'relearning' ? 0 : 1;
  }

  const elapsedDays = Math.max(0, nowMs - lastMs) / MS_PER_DAY;
  return retrievabilityAt(elapsedDays, stability);
}

/**
 * Deterministic interval fuzzing.
 *
 * FSRS fuzzes intervals in the 2.5–30 day range by ±15% / ±10% / ±5%. The
 * pseudo-random offset is derived from the interval itself, so the same input
 * always produces the same output (no hidden RNG state).
 */
export function applyFuzz(days: number, enabled: boolean = true): number {
  if (!Number.isFinite(days)) return 1;
  const interval = Math.max(1, Math.round(days));
  if (!enabled || interval < 3) return interval;

  let factor: number;
  if (interval < 7) factor = 0.15;
  else if (interval < 20) factor = 0.1;
  else if (interval < 30) factor = 0.05;
  else return interval; // >= 30 days: FSRS does not fuzz

  const delta = interval * factor;
  const offset = (hashToUnit(interval) * 2 - 1) * delta;
  const fuzzed = Math.round(interval + offset);
  return clamp(fuzzed, Math.max(1, Math.ceil(interval - delta)), Math.floor(interval + delta));
}

/** Integer hash -> [0, 1). Deterministic for a given integer input. */
function hashToUnit(value: number): number {
  let x = Math.floor(value) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  x ^= x >>> 15;
  return (x >>> 0) / 4_294_967_296;
}

function cloneCard(card: FsrsCard): FsrsCard {
  return {
    ...card,
    due: card.due instanceof Date ? new Date(card.due.getTime()) : new Date(0),
    lastReview:
      card.lastReview instanceof Date
        ? new Date(card.lastReview.getTime())
        : null,
  };
}

function computeReview(
  card: FsrsCard,
  rating: Rating,
  now: Date,
  options?: SchedulerOptions,
): ComputedReview {
  if (!isRating(rating)) {
    throw new RangeError('rating must be 1 (Again), 2 (Hard), 3 (Good) or 4 (Easy)');
  }
  const nowMs = requireTime(now, 'now');
  const opts = resolveOptions(options);
  const weights = opts.weights;

  const state: CardState = isCardState(card.state) ? card.state : 'new';
  const lastMs =
    card.lastReview instanceof Date && Number.isFinite(card.lastReview.getTime())
      ? card.lastReview.getTime()
      : null;

  const elapsedDaysExact =
    lastMs === null ? 0 : Math.max(0, nowMs - lastMs) / MS_PER_DAY;
  const elapsedDays = Math.max(0, Math.floor(elapsedDaysExact + 1e-9));

  const reps = Number.isFinite(card.reps) ? Math.max(0, Math.floor(card.reps)) : 0;
  const lapses = Number.isFinite(card.lapses)
    ? Math.max(0, Math.floor(card.lapses))
    : 0;

  let stability = Number.isFinite(card.stability)
    ? Math.max(0, card.stability)
    : 0;
  if (stability < MIN_STABILITY) stability = 0;

  let difficulty = Number.isFinite(card.difficulty)
    ? clamp(card.difficulty, 1, 10)
    : 0;

  const priorRetrievability =
    state === 'new' || lastMs === null
      ? 1
      : retrievabilityAt(elapsedDaysExact, stability);

  const priorDifficulty =
    difficulty > 0 ? difficulty : initDifficulty(rating, weights);

  let nextStability: number;
  let nextDifficulty: number;
  let nextState: CardState;
  let intervalDays: number;
  let nextLapses = lapses;

  if (state === 'new') {
    nextStability = initStability(rating, weights);
    nextDifficulty = initDifficulty(rating, weights);

    if (rating === 1) {
      nextState = 'learning';
      intervalDays = LEARNING_STEPS_MINUTES[0] / MINUTES_PER_DAY;
    } else if (rating === 2) {
      nextState = 'learning';
      intervalDays = LEARNING_STEPS_MINUTES[1] / MINUTES_PER_DAY;
    } else if (rating === 3) {
      nextState = 'review';
      intervalDays = GRADUATING_INTERVAL_DAYS;
    } else {
      nextState = 'review';
      intervalDays = stabilityToInterval(nextStability, opts);
    }
  } else if (state === 'learning' || state === 'relearning') {
    nextDifficulty = computeNextDifficulty(priorDifficulty, rating, weights);
    nextStability =
      stability > 0
        ? shortTermStability(stability, rating, weights)
        : initStability(rating, weights);

    if (state === 'relearning') {
      if (rating === 1 || rating === 2) {
        nextState = 'relearning';
        intervalDays = RELEARNING_STEP_MINUTES / MINUTES_PER_DAY;
      } else {
        nextState = 'review';
        intervalDays =
          rating === 4
            ? Math.max(
                GRADUATING_INTERVAL_DAYS,
                stabilityToInterval(nextStability, opts),
              )
            : GRADUATING_INTERVAL_DAYS;
      }
    } else {
      const step = learningStep(card);
      const lastStep = LEARNING_STEPS_MINUTES.length - 1;

      if (rating === 1) {
        nextState = 'learning';
        intervalDays = LEARNING_STEPS_MINUTES[0] / MINUTES_PER_DAY;
      } else if (rating === 2) {
        // Hard repeats the current step (bounded to the final step).
        nextState = 'learning';
        intervalDays =
          LEARNING_STEPS_MINUTES[Math.min(step, lastStep)] / MINUTES_PER_DAY;
      } else if (rating === 3) {
        if (step < lastStep) {
          nextState = 'learning';
          intervalDays = LEARNING_STEPS_MINUTES[step + 1] / MINUTES_PER_DAY;
        } else {
          nextState = 'review';
          intervalDays = GRADUATING_INTERVAL_DAYS;
        }
      } else {
        nextState = 'review';
        intervalDays = Math.max(
          GRADUATING_INTERVAL_DAYS,
          stabilityToInterval(nextStability, opts),
        );
      }
    }
  } else {
    // state === 'review'
    if (rating === 1) {
      nextStability = computeForgetStability(
        priorDifficulty,
        stability,
        priorRetrievability,
        weights,
      );
      nextDifficulty = computeNextDifficulty(priorDifficulty, 1, weights);
      nextState = 'relearning';
      nextLapses = lapses + 1;
      intervalDays = RELEARNING_STEP_MINUTES / MINUTES_PER_DAY;
    } else {
      nextStability =
        elapsedDays === 0 && lastMs !== null
          ? shortTermStability(stability, rating, weights)
          : computeRecallStability(
              priorDifficulty,
              stability,
              priorRetrievability,
              rating,
              weights,
            );
      nextDifficulty = computeNextDifficulty(priorDifficulty, rating, weights);
      nextState = 'review';
      intervalDays = stabilityToInterval(nextStability, opts);
    }
  }

  // ---- sanitize the interval -------------------------------------------
  let finalInterval = intervalDays;
  if (!Number.isFinite(finalInterval) || finalInterval <= 0) {
    finalInterval = 1 / MINUTES_PER_DAY;
  }

  if (finalInterval < 1) {
    // Sub-day learning / relearning step: always shorter than one day.
    finalInterval = clamp(finalInterval, 1 / MINUTES_PER_DAY, 0.999);
  } else {
    let days = Math.max(1, Math.round(finalInterval));
    if (opts.enableFuzz) {
      days = applyFuzz(days, true);
    }
    finalInterval = clamp(days, 1, opts.maximumInterval);
  }

  const rawDueMs = nowMs + finalInterval * MS_PER_DAY;
  const dueMs = Number.isFinite(rawDueMs) ? rawDueMs : nowMs + MS_PER_DAY;

  const nextCard: FsrsCard = {
    due: new Date(dueMs),
    stability: roundTo(clampStability(nextStability), 6),
    difficulty: roundTo(clampDifficulty(nextDifficulty), 6),
    elapsedDays,
    scheduledDays: finalInterval >= 1 ? Math.round(finalInterval) : 0,
    reps: reps + 1,
    lapses: nextLapses,
    state: nextState,
    lastReview: new Date(nowMs),
  };

  return {
    card: nextCard,
    intervalDays: finalInterval,
    retrievability: priorRetrievability,
  };
}

/**
 * Apply a single review to a card and return the new card plus its interval.
 *
 * The input card is never mutated. If `now` is earlier than `lastReview`
 * (clock skew / backdated review), elapsed time is treated as 0.
 */
export function schedule(
  card: FsrsCard,
  rating: Rating,
  now: Date = new Date(),
  options?: SchedulerOptions,
): ScheduleResult {
  return computeReview(card, rating, now, options);
}

/**
 * Apply a review and also produce an audit log. Convenience wrapper around
 * `schedule()` that captures the pre-review state.
 */
export function review(
  card: FsrsCard,
  rating: Rating,
  now: Date = new Date(),
  options?: SchedulerOptions,
): SchedulingInfo {
  const nowMs = requireTime(now, 'now');
  const result = computeReview(card, rating, now, options);

  const reviewLog: ReviewLog = {
    rating,
    state: isCardState(card.state) ? card.state : 'new',
    due: card.due instanceof Date ? new Date(card.due.getTime()) : new Date(nowMs),
    stability: Number.isFinite(card.stability) ? card.stability : 0,
    difficulty: Number.isFinite(card.difficulty) ? card.difficulty : 0,
    elapsedDays: result.card.elapsedDays,
    scheduledDays: Number.isFinite(card.scheduledDays)
      ? Math.max(0, Math.round(card.scheduledDays))
      : 0,
    review: new Date(nowMs),
  };

  return { card: result.card, reviewLog };
}

/**
 * Preview the four possible outcomes of reviewing `card` at `now`, without
 * mutating the input.
 */
export function nextInterval(
  card: FsrsCard,
  now: Date = new Date(),
  options?: SchedulerOptions,
): Record<Rating, IntervalPreview> {
  const nowMs = requireTime(now, 'now');
  const preview = {} as Record<Rating, IntervalPreview>;

  for (const rating of RATING_VALUES) {
    const result = computeReview(cloneCard(card), rating, now, options);
    preview[rating] = {
      rating,
      label: RATING_LABELS[rating],
      intervalDays: result.intervalDays,
      intervalMinutes: Math.round(result.intervalDays * MINUTES_PER_DAY),
      due: result.card.due,
      state: result.card.state,
      stability: result.card.stability,
      difficulty: result.card.difficulty,
      retrievability: result.retrievability,
    };
  }

  return preview;
}
