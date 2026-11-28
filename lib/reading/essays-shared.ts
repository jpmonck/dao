/**
 * Thresholds for the classical-register essay, client-safe.
 *
 * `grammar.formal` states its evidence as annotating ten classical constructions in
 * a modern essay and paraphrasing each. The annotation half is checkable and the
 * paraphrasing half is checkable too, once "paraphrase" is a choice among four: each
 * question asks what the construction does in the sentence it sits in, and three of
 * the options are the modern misreadings that make this milestone hard — 未尝 as
 * "never", 但 as "but", 至于 as "up to".
 *
 * Nine of ten is met; six or fewer fails. Ten would be a stricter bar than the
 * milestone states and would call one slip an absence of register.
 */
export const ESSAY_POINT = "classical.recognise";
export const ESSAY_QUESTIONS = 10;
export const ESSAY_PASS = 9;
export const ESSAY_FAIL = 6;

/** A modern essay, not a passage: the milestone says "essay". */
export const ESSAY_MIN_CHARS = 400;

export type EssayVerdict = "pass" | "fail" | "unjudged";

export function essayVerdict(correct: number): EssayVerdict {
  if (correct >= ESSAY_PASS) return "pass";
  if (correct <= ESSAY_FAIL) return "fail";
  return "unjudged";
}
