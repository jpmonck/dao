/**
 * What the learner actually did today, and how much of it can be timed.
 *
 * The score strip on `/today` used to read `Minutes today` and take its number
 * from completed session stages. That is a true number about a narrow thing —
 * the guided session — wearing a label that promises the whole day. A learner
 * who spent twenty minutes on dictation, tone pairs and spaced review watched it
 * say `0` while the streak next to it said "earned today". Two adjacent facts
 * contradicting each other is worse than a missing fact.
 *
 * The fix is not to invent minutes. Nothing in the browser records how long a
 * drill answer took: `dao.practice.v1` has an `at` per answer and no duration,
 * and review cards store the last review time only. A model of "one answer is
 * about a minute" would be a guess dressed as a measurement, and this product
 * does not do that with content, so it should not do it with time either.
 *
 * So this reports two different things, each measured:
 *
 * - `minutes`: work whose duration is *known*. A unit lesson declares
 *   `targetMinutes`; a completed non-lesson stage records the minutes the
 *   runner measured. Both are real numbers about the work done.
 * - `untimed`: items finished today that carry no duration — drill answers and
 *   review cards. A count, not a conversion.
 *
 * The caller shows whichever one it has. If there is timed work, the headline
 * is minutes and the items are noted alongside; if there is only untimed work,
 * the headline is the count, because a `0` there would be a lie about a day the
 * learner spent working.
 */
import type { StageKind } from "./model";

export interface TodayStage {
  id: string;
  kind: StageKind;
  minutes: number;
}

export interface TodayCompletedStage {
  id: string;
  /** ISO timestamp. */
  at: string;
  /** Minutes the runner measured, or the stage's estimate if it could not. */
  minutes: number;
}

export interface TodayUnit {
  id: string;
  /** Declared minutes for the lesson, or null when the syllabus does not say. */
  minutes: number | null;
}

export interface TodayMeasureInput {
  /** The learner's local calendar day, as `localDate` produces it. */
  day: string;
  /** The same bucketing function the streak uses, so the two cannot disagree. */
  toLocalDay: (date: Date) => string;
  stages: ReadonlyArray<TodayStage>;
  completed: ReadonlyArray<TodayCompletedStage>;
  units: ReadonlyArray<TodayUnit>;
  /** Unit id to completion time in epoch milliseconds. */
  unitTimes: ReadonlyMap<string, number>;
  /** Drill answers, each with an ISO `at`. */
  attempts: ReadonlyArray<{ at: string }>;
  /** Review cards, each with the ISO time of its last review. */
  reviews: ReadonlyArray<{ lastReview: string | null }>;
}

export interface TodayMeasure {
  /** Minutes of work whose duration is known. */
  minutes: number;
  /** Items finished today whose duration nothing recorded. */
  untimed: number;
  /** Of `untimed`, how many were drill answers. */
  attempts: number;
  /** Of `untimed`, how many were review cards. */
  reviews: number;
  /** True when the minute figure includes a lesson's declared minutes. */
  includesLesson: boolean;
}

function onDay(iso: string | null, day: string, toLocalDay: (date: Date) => string): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return toLocalDay(parsed) === day;
}

export function measureToday(input: TodayMeasureInput): TodayMeasure {
  const { day, toLocalDay } = input;
  const byId = new Map(input.stages.map((stage) => [stage.id, stage]));

  let stageMinutes = 0;
  let lessonStageMinutes = 0;

  for (const entry of input.completed) {
    if (!onDay(entry.at, day, toLocalDay)) continue;
    const stage = byId.get(entry.id);
    const minutes = Number.isFinite(entry.minutes) ? Math.max(0, entry.minutes) : 0;
    // A lesson stage is derived from finishing the unit, so its minutes and the
    // unit's declared minutes describe the same work. They are reconciled below
    // rather than added, or a single lesson would count twice.
    if (stage?.kind === "lesson" || entry.id === "lesson") {
      lessonStageMinutes += minutes;
    } else {
      stageMinutes += minutes;
    }
  }

  let unitMinutes = 0;
  for (const unit of input.units) {
    const at = input.unitTimes.get(unit.id);
    if (at === undefined || !Number.isFinite(at)) continue;
    if (toLocalDay(new Date(at)) !== day) continue;
    if (unit.minutes === null || !Number.isFinite(unit.minutes)) continue;
    unitMinutes += Math.max(0, unit.minutes);
  }

  // Both are estimates of the same lesson; the larger one is the least wrong,
  // and neither can inflate the day beyond the work that was actually declared.
  const lessonMinutes = Math.max(unitMinutes, lessonStageMinutes);

  let attemptCount = 0;
  let reviewCount = 0;

  for (const attempt of input.attempts) {
    attemptCount += onDay(attempt.at, day, toLocalDay) ? 1 : 0;
  }
  for (const review of input.reviews) {
    reviewCount += onDay(review.lastReview, day, toLocalDay) ? 1 : 0;
  }

  return {
    minutes: Math.round(stageMinutes + lessonMinutes),
    untimed: attemptCount + reviewCount,
    attempts: attemptCount,
    reviews: reviewCount,
    includesLesson: lessonMinutes > 0,
  };
}
