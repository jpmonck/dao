/**
 * Constants for the news-bulletin listening measurement.
 *
 * Client-safe: the atlas evidence engine imports this, and that engine runs in
 * the browser, so nothing here may touch the filesystem.
 */

/**
 * `listening.news` asks for six questions on an unseen two-minute broadcast, with
 * no transcript.
 *
 * The controls that make it fair: the audio is a single unbroken bulletin, the
 * transcript is not on the page until the questions are answered, and the
 * questions are in English so the task is listening rather than reading speed.
 */
export const NEWS_LISTEN_POINT = "news.listen";

/** The milestone's number. */
export const NEWS_LISTEN_QUESTIONS = 6;

/**
 * Five of six is 83%, and the milestone names six questions rather than a
 * percentage. Missing one may be a detail; missing two is not comprehension of
 * the broadcast.
 */
export const NEWS_LISTEN_PASS = 5;
/** Two or fewer is a falsification, not a near miss. */
export const NEWS_LISTEN_FAIL = 2;

export function newsListenVerdict(correct: number): "pass" | "fail" | "unjudged" {
  if (correct >= NEWS_LISTEN_PASS) return "pass";
  if (correct <= NEWS_LISTEN_FAIL) return "fail";
  return "unjudged";
}
