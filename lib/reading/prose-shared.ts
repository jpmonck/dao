/**
 * The thresholds for reading a page of literary prose, client-safe.
 *
 * `script.char-3500` states its evidence as "a page of a modern novel with under
 * 3% unknown characters". Two things follow from that wording and shape every
 * number here:
 *
 * - The sample is weighted to the tail. A page of modern prose is mostly
 *   characters the reader met at the 1,800 level, so a sample drawn evenly reports
 *   ~99% for someone who stalls on every rare character — it measures the page's
 *   easy majority and calls it reading. All 34 questions are therefore drawn from
 *   band 6 and 7 characters, the ones that separate 1,800 from 3,500.
 * - The bar converts back to the milestone's own number. On this page 97 of the
 *   492 characters (19.7%) are band 5 and up, so missing n of 34 tail characters
 *   is roughly n/34 × 19.7% of the page. Missing four is 2.3%, still under 3%;
 *   missing six is 3.5% and out. Hence 30 passes and 28 or fewer fails, which is
 *   the stated bar rather than a stricter one invented here.
 */

export const PROSE_POINT = "prose.recognise";

export const PROSE_CHAR_QUESTIONS = 34;
export const PROSE_WORD_QUESTIONS = 8;

/**
 * 30 of 34 tail characters ≈ 2.3% unknown across the page, inside the milestone's
 * 3%. 28 or fewer ≈ 3.5% and out. 29 sits between and is not judged.
 */
export const PROSE_CHAR_PASS = 30;
export const PROSE_CHAR_FAIL = 28;

export const PROSE_WORD_PASS = 7;
export const PROSE_WORD_FAIL = 3;

/** A page, not a paragraph: shorter than this is not the milestone's text. */
export const PROSE_MIN_CHARS = 400;

export type ProseVerdict = "pass" | "fail" | "unjudged";

/**
 * The two question sets have to be judged together, because the milestone is one
 * claim about one page: recognising the characters and knowing what the words
 * mean. Characters alone can pass a text nobody understood; glosses alone can
 * pass a text read by guessing from context.
 */
export function proseVerdict(charsCorrect: number, wordsCorrect: number): ProseVerdict {
  if (charsCorrect >= PROSE_CHAR_PASS && wordsCorrect >= PROSE_WORD_PASS) return "pass";
  if (charsCorrect <= PROSE_CHAR_FAIL || wordsCorrect <= PROSE_WORD_FAIL) return "fail";
  return "unjudged";
}
