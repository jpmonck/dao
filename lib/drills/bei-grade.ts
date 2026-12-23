/**
 * Grading for the 把/被 transformation drill.
 *
 * Client-safe by construction: this module has no imports, reads no files and
 * touches no network. The item bank lives in `bei.ts`; the drill imports only
 * types from there, so the server bank never enters the client bundle.
 *
 * The drill is four-way recognition, so grading is a comparison of the chosen
 * index. What that cannot measure is production: a learner can pick the right
 * rendering and still be unable to write one, or explain in their own words
 * when 把 is preferred over 被. The one-line `whenPreferred` is the only part of
 * the explanation half this module can report on.
 */

/**
 * The five ways a 把/被 rendering actually fails. These are not random
 * shuffles: they are the mistakes the construction invites, and every
 * distractor in the bank carries exactly one of them.
 */
export type BeiFailureMode =
  | "marker-order"
  | "bei-verb"
  | "missing-complement"
  | "roles-swapped"
  | "bare-verb";

/** Canonical order, so coverage reports and tests agree on the five. */
export const BEI_FAILURE_ORDER: readonly BeiFailureMode[] = [
  "marker-order",
  "bei-verb",
  "missing-complement",
  "roles-swapped",
  "bare-verb",
];

/** Learner-facing names. Short enough to sit in an option badge. */
export const BEI_FAILURE_LABELS: Record<BeiFailureMode, string> = {
  "marker-order": "把 or 被 in the wrong place",
  "bei-verb": "被 with no result after the verb",
  "missing-complement": "Missing result or destination after the verb",
  "roles-swapped": "Who did it and who it happened to are swapped",
  "bare-verb": "Verb left with no result",
};

export type BeiConstruction = "ba" | "bei";

/**
 * The practice-log point id. The atlas milestone is `grammar.bei`; the log
 * records the drill point, because a milestone is judged from evidence for one
 * concrete structure, not from a domain-wide percentage.
 */
export const BEI_POINT = "bei.transform";

/**
 * The shape grading needs. Deliberately narrower than the bank's `BeiItem` so
 * this module cannot depend on the server file.
 */
export interface BeiGradeOption {
  zh: string;
  /** null marks the one grammatical rendering. */
  failure: BeiFailureMode | null;
  /** Why this rendering works, or the failure it exhibits. */
  reason: string;
}

export interface BeiGradeItem {
  id: string;
  base: string;
  gloss: string;
  answer: string;
  answerIndex: number;
  /** The sampled "when is this preferred?" line. */
  why: string;
  options: readonly BeiGradeOption[];
}

export type BeiVerdict = "correct" | "wrong" | "empty";

export interface BeiGrade {
  correct: boolean;
  verdict: BeiVerdict;
  expected: string;
  expectedIndex: number;
  chosen: BeiGradeOption | null;
  chosenIndex: number | null;
  /** The failure mode of the chosen option, or null when it is grammatical. */
  failure: BeiFailureMode | null;
  /** Why the grammatical option is grammatical. */
  correctReason: string;
  /** When the construction is preferred. This is the sampled explanation half. */
  whenPreferred: string;
  /** A single readable paragraph for the feedback panel. */
  feedback: string;
}

/**
 * Grade one choice.
 *
 * Never throws: a null, non-integer or out-of-range index is simply "no
 * answer". The drill only sends real indices, but the log and tests should not
 * be able to break a render.
 */
export function gradeBeiAnswer(
  item: BeiGradeItem,
  chosenIndex: number | null | undefined,
): BeiGrade {
  const index =
    typeof chosenIndex === "number" &&
    Number.isInteger(chosenIndex) &&
    chosenIndex >= 0 &&
    chosenIndex < item.options.length
      ? chosenIndex
      : null;

  const correctOption = item.options[item.answerIndex];
  const correctReason = correctOption?.reason ?? "";
  const whenPreferred = item.why;

  if (index === null) {
    return {
      correct: false,
      verdict: "empty",
      expected: item.answer,
      expectedIndex: item.answerIndex,
      chosen: null,
      chosenIndex: null,
      failure: null,
      correctReason,
      whenPreferred,
      feedback: `No answer given. The grammatical rendering is ${item.answer}. ${correctReason}`,
    };
  }

  const chosen = item.options[index] ?? null;
  // Trust the index rather than the failure flag: if a bank edit ever made the
  // grammatical option carry a failure label, the test would catch it, but the
  // grader should still agree with the item's own answer key.
  const correct = index === item.answerIndex;

  if (correct) {
    return {
      correct: true,
      verdict: "correct",
      expected: item.answer,
      expectedIndex: item.answerIndex,
      chosen,
      chosenIndex: index,
      failure: null,
      correctReason,
      whenPreferred,
      feedback: `${correctReason} ${whenPreferred}`,
    };
  }

  return {
    correct: false,
    verdict: "wrong",
    expected: item.answer,
    expectedIndex: item.answerIndex,
    chosen,
    chosenIndex: index,
    failure: chosen?.failure ?? null,
    correctReason,
    whenPreferred,
    feedback: `${chosen?.reason ?? "That rendering is not grammatical."} The grammatical rendering is ${item.answer}. ${correctReason} ${whenPreferred}`,
  };
}
