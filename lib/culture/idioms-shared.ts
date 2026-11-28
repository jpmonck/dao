/**
 * Thresholds for the chengyu bank, client-safe.
 *
 * `culture.chengyu-50` says "use 50 four-character idioms correctly and explain the
 * story behind each". Neither half is checkable in a browser: correct use happens
 * in conversation, at the right moment, and an origin story is a production task.
 * So this drill is **fail-only**: it can show that the idioms are not recognised,
 * and it never claims they can be used.
 *
 * The task is the one that comes closest to use: a sentence with the idiom taken
 * out, and four idioms to put back, all four of them real idioms a learner might
 * reach for. Guessing is one in four, so a score at chance across fifty items is a
 * real falsification.
 */
export const IDIOM_POINT = "chengyu.recognise";

/** The whole bank, asked in one sitting. Twenty-five of fifty would be a different bar. */
export const IDIOM_ITEMS = 50;

/** Chance is 12.5 with SD 3.1: twenty of fifty is 2.4 SD above chance. */
export const IDIOM_FAIL = 20;

export type IdiomVerdict = "fail" | "unjudged";

/**
 * There is no pass. Scoring above the fail floor writes nothing at all, because
 * recognising an idiom in a sentence is not using it, and a milestone about
 * production has to stay open until something produces.
 */
export function idiomVerdict(correct: number, asked: number): IdiomVerdict {
  if (asked < IDIOM_ITEMS) return "unjudged";
  return correct <= IDIOM_FAIL ? "fail" : "unjudged";
}
