/**
 * Thresholds for reading a news report, client-safe.
 *
 * `reading.news` states its evidence as a 400-character report summarised in five
 * sentences with 85% of the key facts present. Summarising cannot be graded in a
 * browser, so this drill asks the facts directly: ten questions on the report's
 * ten load-bearing details, in English, so that the test is reading and not
 * writing.
 *
 * That substitution cuts both ways and both are said in the record: answering ten
 * factual questions is easier than writing a summary, so a pass is not proof of
 * summarising, and it is harder to bluff than a summary would be, because there is
 * nothing to hand in but the answer.
 *
 * Nine of ten is 90%, the smallest whole count at or above 85%. Six or fewer of
 * ten is 60%: with four options chance is 2.5, and a score at that level on facts
 * stated outright means the report was not read.
 */

export const REPORT_POINT = "report.comprehend";

export const REPORT_QUESTIONS = 10;

/** 9/10 = 90%, at or above the milestone's 85% of key facts. */
export const REPORT_PASS = 9;
/** 6/10 = 60%: reading at chance with the text hidden a moment ago. */
export const REPORT_FAIL = 6;

/** A report, not a paragraph: the milestone names 400 characters. */
export const REPORT_MIN_CHARS = 360;

export type ReportVerdict = "pass" | "fail" | "unjudged";

export function reportVerdict(correct: number): ReportVerdict {
  if (correct >= REPORT_PASS) return "pass";
  if (correct <= REPORT_FAIL) return "fail";
  return "unjudged";
}
