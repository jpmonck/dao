/**
 * Which days did the learner actually study?
 *
 * The streak used to count one thing only: a *finished* session on `/today`.
 * That was accurate while `/today` was the only way to study, and it stopped
 * being accurate the moment the app grew first-class unit lessons, a review
 * queue and standalone drills. A learner who spent twenty honest minutes on a
 * unit and then cleared ten due cards would open Today and read "No streak yet.
 * Today would start one." — the app telling them the work did not happen.
 *
 * So attendance is the union of every store that records *measured* study:
 *
 *  - finished sessions (`dao.session.*`, via the caller's history),
 *  - graded practice attempts (`dao.practice.v1`),
 *  - review cards that were actually graded, not merely due (`dao.review.v1`),
 *  - unit completions (`dao.units-at.v1`).
 *
 * Two deliberate exclusions:
 *
 *  - **Opening a page is not studying.** Nothing here counts a visit.
 *  - **A card that exists is not a card answered.** Review contributes only the
 *    `lastReview` timestamp, so a queue seeded at placement does not hand the
 *    learner a streak they did not earn.
 *
 * Dates are the learner's *local* calendar days. An attempt at 23:50 belongs to
 * that day, not to tomorrow UTC.
 */

/** Anything with a timestamp we can trust to mean "this happened". */
export interface StudyEvidence {
  /** ISO timestamps from the practice log. */
  attempts?: ReadonlyArray<{ at: string }>;
  /** Cards carrying the moment they were last graded, if ever. */
  reviews?: ReadonlyArray<{ lastReview: string | null }>;
  /** Millisecond completion times from `dao.units-at.v1`. */
  unitTimes?: Iterable<number>;
}

/**
 * Local `YYYY-MM-DD` for an ISO string or epoch milliseconds.
 *
 * Returns null for anything unparseable rather than throwing: one corrupt entry
 * must not cost a learner their streak.
 */
function localDay(value: string | number, toDate: (date: Date) => string): string | null {
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return toDate(date);
}

/**
 * The set of local days with evidence of real study.
 *
 * `toLocalDay` is passed in rather than imported so this stays testable in any
 * timezone and so there is exactly one place that defines "a day".
 */
export function evidenceDays(
  evidence: StudyEvidence,
  toLocalDay: (date: Date) => string,
): Set<string> {
  const days = new Set<string>();

  for (const attempt of evidence.attempts ?? []) {
    const day = localDay(attempt.at, toLocalDay);
    if (day) days.add(day);
  }

  for (const review of evidence.reviews ?? []) {
    // A card with no `lastReview` has never been graded; scheduled is not studied.
    if (!review.lastReview) continue;
    const day = localDay(review.lastReview, toLocalDay);
    if (day) days.add(day);
  }

  for (const time of evidence.unitTimes ?? []) {
    if (!Number.isFinite(time)) continue;
    const day = localDay(time, toLocalDay);
    if (day) days.add(day);
  }

  return days;
}

/**
 * Attendance including session dates, for `streakOf`.
 *
 * Kept separate from `evidenceDays` so the caller can merge the session history
 * it already holds without this module having to know the session schema.
 */
export function attendanceDays(
  sessionDays: Iterable<string>,
  evidence: StudyEvidence,
  toLocalDay: (date: Date) => string,
): Set<string> {
  return new Set([...sessionDays, ...evidenceDays(evidence, toLocalDay)]);
}
