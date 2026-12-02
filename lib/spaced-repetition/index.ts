/**
 * Spaced repetition — public scheduler API.
 *
 * **FSRS v5 is the only scheduler.** The SM-2 `SRSEngine` was deleted on
 * 2026-12-02: it was exported from nothing, imported by nothing, and named three
 * columns no migration creates (`user_radical_progress.next_review`,
 * `user_radical_progress.last_reviewed`, `practice_sessions.session_date`).
 * Keeping a second scheduler alive on paper is how two sources of truth start.
 * The FSRS implementation is pure and has no database dependency, so it can be
 * tested and run anywhere.
 *
 * Persistence mapping to `public.hsk_item_progress` (scripts/011_hsk_spine_schema.sql):
 *
 * | `FsrsCard` field | `hsk_item_progress` column | Notes                                  |
 * | ---------------- | -------------------------- | -------------------------------------- |
 * | `stability`      | `stability` (double)       | Days until recall decays to 90%.       |
 * | `difficulty`     | `difficulty` (double)      | Clamped to [1, 10].                    |
 * | `reps`           | `reps` (integer)           | Total reviews.                         |
 * | `lapses`         | `lapses` (integer)         | Times a review card was rated Again.   |
 * | `lastReview`     | `last_review` (timestamptz)| Store as ISO-8601; `null` when new.    |
 * | `due`            | `due` (timestamptz)        | Store as ISO-8601.                     |
 * | `state`          | `state` (text)             | 'new' | 'learning' | 'review' | 'relearning'. |
 *
 * `elapsedDays` and `scheduledDays` are bookkeeping fields used by the
 * scheduler and for review auditing; they do not need a column of their own.
 * `hsk_lesson_sessions` is unrelated to scheduling and should be written
 * separately by the lesson UI.
 */

export * from './fsrs';
