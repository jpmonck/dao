/**
 * Constants for the unseen-news measurement, shared with the evidence engine.
 *
 * Client-safe: no imports, no filesystem. `lib/atlas/evidence.ts` is imported by
 * browser components, so anything it reads has to be a literal.
 */

/**
 * `script.char-1800` asks for an unseen 150-character news item read at 95%
 * character recognition with 80% of compounds glossed.
 *
 * Two things make that measurable rather than self-reported. The characters are
 * sampled from the item the reader has just read, so the sample frame is the
 * text itself; and both questions are four-way, so a quarter of the guesses land
 * and a score near 95% cannot be reached by guessing.
 */
export const NEWS_POINT = "news.read";

/** Enough characters sampled that 95% is expressible: 19 of 20. */
export const NEWS_CHAR_QUESTIONS = 20;
/** Enough compounds that 80% is expressible: 8 of 10. */
export const NEWS_WORD_QUESTIONS = 10;

/** The milestone's two bars. */
export const NEWS_CHAR_PASS = 0.95;
export const NEWS_WORD_PASS = 0.8;

/**
 * Below these, the item is a falsification rather than a near miss.
 *
 * They are not the complement of the pass bars: a reader at 92% characters and
 * 78% compounds has not failed the milestone, they have not met it — the
 * difference matters, because a failed record in the atlas is a claim that the
 * capability is absent.
 */
export const NEWS_CHAR_FAIL = 0.7;
export const NEWS_WORD_FAIL = 0.5;

/** The milestone names 150 characters. */
export const NEWS_MIN_CHARS = 150;

/** What the item asks for, in the record's own words. */
export function newsVerdict(chars: number, words: number): "pass" | "fail" | "unjudged" {
  const charRate = chars / NEWS_CHAR_QUESTIONS;
  const wordRate = words / NEWS_WORD_QUESTIONS;
  if (charRate >= NEWS_CHAR_PASS && wordRate >= NEWS_WORD_PASS) return "pass";
  if (charRate < NEWS_CHAR_FAIL || wordRate < NEWS_WORD_FAIL) return "fail";
  return "unjudged";
}
