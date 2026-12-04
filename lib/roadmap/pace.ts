/**
 * Am I on track for ninety days?
 *
 * `/roadmap` answers the forward question — "if I do this daily, where do I end
 * up?" — and deliberately holds no dates, so its day numbers stay stable. This
 * module answers the other question, which only becomes askable once a learner
 * has started: *given where I actually am, is the window still reachable?*
 *
 * Three rules keep it honest rather than encouraging:
 *
 *  1. **It refuses to judge on day one.** A learner who finishes two units on
 *     their first day would be projected to finish the course in a fortnight.
 *     Judgement starts after `MIN_DAYS_TO_JUDGE` days.
 *  2. **It compares against the course, not against a good feeling.** The line
 *     is every unit in the window divided by the days in it. That number is
 *     uncomfortable, and it is the number the learner's question implies.
 *  3. **A projection is an extrapolation, and is labelled as one.** It is what
 *     the current rate reaches if nothing changes — not a prediction, and not a
 *     promise.
 *
 * Pure and date-free: the caller supplies elapsed days, so this is testable
 * without a clock.
 */

/** Below this, a rate is noise rather than evidence. */
export const MIN_DAYS_TO_JUDGE = 3;

/** How far off the line still counts as "on it". A day's plan is bumpy. */
export const TOLERANCE_UNITS = 2;

export type PaceStatus =
  /** Nothing finished yet, so there is no rate to measure. */
  | "not-started"
  /** Started, but too few days have passed to say anything fair. */
  | "too-early"
  | "ahead"
  | "on-pace"
  | "behind"
  /** The ninety days have been used up. */
  | "window-closed";

export interface PaceInput {
  /** Units marked complete in this browser. */
  completedUnits: number;
  /** Whole days since the first completion. Same day is 0. */
  daysElapsed: number;
  /** Units in the whole course. */
  unitsTotal: number;
  /** Length of the window in days (ninety, for the ninety-day page). */
  windowDays: number;
}

export interface Pace {
  status: PaceStatus;
  completedUnits: number;
  /** Days counted as worked, including today. Always at least 1 once started. */
  activeDays: number;
  /** Units the straight line says should be done by now, rounded down. */
  expectedUnits: number;
  /** completed − expected. Signed: positive is ahead. */
  deltaUnits: number;
  /** Units per active day sustained so far. */
  unitsPerDay: number;
  /**
   * Units per active day needed to place every unit inside the window.
   * This is the honest course-completion requirement, not a suggestion.
   */
  requiredPerDay: number;
  /** Units the current rate reaches by the end of the window. */
  projectedUnits: number;
  daysRemaining: number;
  percentComplete: number;
}

export function measurePace(input: PaceInput): Pace {
  const unitsTotal = Math.max(0, Math.floor(input.unitsTotal));
  const windowDays = Math.max(1, Math.floor(input.windowDays));
  const completedUnits = Math.min(unitsTotal, Math.max(0, Math.floor(input.completedUnits)));
  const rawElapsed = Math.max(0, Math.floor(input.daysElapsed));

  const requiredPerDay = unitsTotal > 0 ? unitsTotal / windowDays : 0;
  const daysRemaining = Math.max(0, windowDays - rawElapsed);
  const percentComplete = unitsTotal > 0 ? (completedUnits / unitsTotal) * 100 : 0;

  if (completedUnits === 0) {
    return {
      status: "not-started",
      completedUnits,
      activeDays: 0,
      expectedUnits: 0,
      deltaUnits: 0,
      unitsPerDay: 0,
      requiredPerDay,
      projectedUnits: 0,
      daysRemaining,
      percentComplete: 0,
    };
  }

  // Today counts as a worked day, so a completion on day one is one active day,
  // not zero. Without this the rate divides by nothing on the first evening.
  const activeDays = Math.min(windowDays, rawElapsed + 1);
  const unitsPerDay = completedUnits / activeDays;
  const expectedUnits = Math.min(
    unitsTotal,
    Math.floor((unitsTotal * activeDays) / windowDays),
  );
  const deltaUnits = completedUnits - expectedUnits;
  const projectedUnits = Math.min(unitsTotal, Math.round(unitsPerDay * windowDays));

  let status: PaceStatus;
  if (rawElapsed >= windowDays) {
    status = completedUnits >= unitsTotal ? "on-pace" : "window-closed";
  } else if (activeDays < MIN_DAYS_TO_JUDGE) {
    status = "too-early";
  } else if (deltaUnits >= TOLERANCE_UNITS) {
    status = "ahead";
  } else if (deltaUnits <= -TOLERANCE_UNITS) {
    status = "behind";
  } else {
    status = "on-pace";
  }

  return {
    status,
    completedUnits,
    activeDays,
    expectedUnits,
    deltaUnits,
    unitsPerDay,
    requiredPerDay,
    projectedUnits,
    daysRemaining,
    percentComplete,
  };
}

/**
 * The sentence a learner reads. Kept here rather than in the component so the
 * numbers and the claim they support cannot drift apart.
 */
export function paceSentence(pace: Pace, windowDays: number): string {
  const units = (value: number) => `${value} ${value === 1 ? "unit" : "units"}`;
  const rate = pace.unitsPerDay >= 0.1 ? pace.unitsPerDay.toFixed(1) : pace.unitsPerDay.toFixed(2);

  switch (pace.status) {
    case "not-started":
      return `The ${windowDays}-day window asks for ${pace.requiredPerDay.toFixed(1)} units a day to place the whole course. Finishing one unit starts the clock.`;
    case "too-early":
      return `${units(pace.completedUnits)} on day ${pace.activeDays}. Too early to call: a rate needs about three days before it means anything.`;
    case "ahead":
      return `${units(pace.completedUnits)} on day ${pace.activeDays}, ${units(Math.abs(pace.deltaUnits))} ahead of the line. At ${rate} a day that projects to ${units(pace.projectedUnits)} by day ${windowDays}.`;
    case "on-pace":
      return `${units(pace.completedUnits)} on day ${pace.activeDays}, within a couple of units of the line. At ${rate} a day that projects to ${units(pace.projectedUnits)} by day ${windowDays}.`;
    case "behind":
      return `${units(pace.completedUnits)} on day ${pace.activeDays}, ${units(Math.abs(pace.deltaUnits))} behind the line. At ${rate} a day that projects to ${units(pace.projectedUnits)} by day ${windowDays}; the window needs ${pace.requiredPerDay.toFixed(1)}.`;
    case "window-closed":
      return `Day ${windowDays} has passed with ${units(pace.completedUnits)} done. The window is closed; the work still counts, and a new window starts whenever you want one.`;
  }
}
