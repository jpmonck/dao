/**
 * Thresholds for following a two-person conversation, client-safe.
 *
 * `listening.dialogue` states its evidence as a three-minute podcast conversation
 * with 80% of the points captured. Ten questions is the smallest round number
 * that expresses 80% exactly — eight of ten — and it keeps the guess floor low
 * enough that a failure means something: with four options, chance is 2.5 of 10,
 * so a score of five or below is a real falsification rather than a bad run of
 * luck. Answer positions are balanced when the items are authored, or chance
 * would not be 2.5.
 *
 * The conversation is scripted and read by two synthesised voices. A pass is
 * evidence about following unscripted-speed speech between two people; it is not
 * evidence about a live podcast with interruptions, laughter and crosstalk.
 */

export const PODCAST_POINT = "podcast.follow";

export const PODCAST_QUESTIONS = 10;

/** 8/10 = 80%, the milestone's own number. */
export const PODCAST_PASS = 8;

/**
 * 5/10 = 50%, about 1.8 standard deviations above the 25% guess floor. Chance is
 * 2.5 of 10, so a blind clicker lands at or below this and is recorded as failed —
 * correctly, because a blind clicker did not follow anything. Six or seven is left
 * unjudged: above chance, below the bar.
 */
export const PODCAST_FAIL = 5;

/** Below the milestone's three minutes it is a different test. */
export const PODCAST_MIN_SECONDS = 150;

export type PodcastVerdict = "pass" | "fail" | "unjudged";

export function podcastVerdict(correct: number): PodcastVerdict {
  if (correct >= PODCAST_PASS) return "pass";
  if (correct <= PODCAST_FAIL) return "fail";
  return "unjudged";
}
