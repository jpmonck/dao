/**
 * Spaced repetition — public scheduler API.
 *
 * `srs-engine.ts` (the `SRSEngine` class) is the **legacy SM-2** implementation.
 * It is kept only for backwards compatibility with the older Supabase tables
 * (`user_radical_progress`, `practice_sessions`). **FSRS v5 is the supported
 * scheduler** for HSK items; new code should import from this module instead.
 * Unlike the legacy engine, the FSRS implementation here is pure and has no
 * database dependency, so it can be tested and run anywhere.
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
