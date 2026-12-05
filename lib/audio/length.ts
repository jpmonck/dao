/**
 * How long a lesson actually is.
 *
 * The player has a clock, the script has a timeline, and until the timeline was
 * laid over real clip lengths neither number meant anything a learner could
 * plan around. These helpers turn the built script into minutes the interface
 * can print, so the unit page and the planner are reading the same measurement.
 */

/** Minimum a lesson could plausibly be; shorter is a broken build, not content. */
const FLOOR_MS = 60_000;

/**
 * Whole minutes, rounded up.
 *
 * Rounded up on purpose: telling someone a lesson takes 10 minutes when the
 * clock reads 10:36 is the kind of small overrun that makes a learner distrust
 * every other estimate on the page.
 */
export function lessonMinutes(totalMs: number): number {
  if (!Number.isFinite(totalMs) || totalMs <= 0) return 0;
  return Math.ceil(totalMs / 60_000);
}

/** `m:ss` for a player that shows its own length. */
export function lessonClock(totalMs: number): string {
  const safe = Number.isFinite(totalMs) && totalMs > 0 ? totalMs : 0;
  const total = Math.round(safe / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** True when a measurement is too short to be a lesson, so the caller can fall back. */
export function measurableLesson(totalMs: number): boolean {
  return Number.isFinite(totalMs) && totalMs >= FLOOR_MS;
}
