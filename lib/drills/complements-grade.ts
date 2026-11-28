/**
 * Grading for the complement drill.
 *
 * Client-safe by construction: no imports, no filesystem, no clock. The bank
 * lives in `complements.ts`; this module holds the failure taxonomy and the pure
 * grader, so the server bank never enters the client bundle.
 *
 * The drill is four-way recognition of a *rewrite*, so it cannot confirm
 * production. What it can do — and what `grammar.complements` is measured on — is
 * rule the capability out: a learner who cannot pick the right complement from
 * four, where three distractors each fail in a named way, does not have the
 * complement system.
 */

/**
 * The five ways a complement sentence actually fails.
 *
 * These are the errors the system invites, not random shuffles. Every distractor
 * in the bank carries exactly one, which is what lets a near-chance score be
 * read as "the complements are not there yet" rather than "the sentences were
 * long".
 */
export type ComplementFailureMode =
  | "missing-complement"
  | "wrong-complement"
  | "potential-form"
  | "direction-reversed"
  | "de-for-de";

/** Canonical order, so coverage reports and tests agree on the five. */
export const COMPLEMENT_FAILURE_ORDER: readonly ComplementFailureMode[] = [
  "missing-complement",
  "wrong-complement",
  "potential-form",
  "direction-reversed",
  "de-for-de",
];

/** Learner-facing names. Short enough to sit in an option badge. */
export const COMPLEMENT_FAILURE_LABELS: Record<ComplementFailureMode, string> = {
  "missing-complement": "Bare verb, no outcome",
  "wrong-complement": "Complement encodes the wrong outcome",
  "potential-form": "得/不 in the wrong place",
  "direction-reversed": "来/去 chosen from the wrong side",
  "de-for-de": "得 written as 的",
};

/**
 * Which of the three complement classes an item exercises. The milestone asks
 * for all three, so the bank and the evidence both count them.
 */
export type ComplementKind = "result" | "direction" | "potential";

export const COMPLEMENT_KIND_LABELS: Record<ComplementKind, string> = {
  result: "Result complement",
  direction: "Directional complement",
  potential: "Potential complement",
};

/**
 * The practice-log point id. The milestone is `grammar.complements`; the log
 * records the drill point so the evidence is tied to one structure rather than a
 * domain-wide grammar percentage.
 */
export const COMPLEMENTS_POINT = "complement.rewrite";

export interface ComplementGradeOption {
  zh: string;
  /** null marks the one grammatical rendering. */
  failure: ComplementFailureMode | null;
  /** Why this rendering works, or the failure it exhibits. */
  reason: string;
}

export interface ComplementGradeItem {
  id: string;
  kind: ComplementKind;
  base: string;
  gloss: string;
  answer: string;
  answerIndex: number;
  /** The complement being tested, e.g. 完 or 得/不. */
  complement: string;
  options: readonly ComplementGradeOption[];
}

export type ComplementVerdict = "correct" | "wrong" | "empty";

export interface ComplementGrade {
  correct: boolean;
  verdict: ComplementVerdict;
  expected: string;
  expectedIndex: number;
  chosen: ComplementGradeOption | null;
  chosenIndex: number | null;
  failure: ComplementFailureMode | null;
  /** Why the grammatical option is grammatical. */
  correctReason: string;
  /** A single readable paragraph for the feedback panel. */
  feedback: string;
}

/**
 * Grade one choice.
 *
 * Never throws: a null, non-integer or out-of-range index is "no answer". The
 * drill only sends real indices, but the log and the tests should not be able to
 * break a render.
 */
export function gradeComplementAnswer(
  item: ComplementGradeItem,
  chosenIndex: number | null | undefined,
): ComplementGrade {
  const index =
    typeof chosenIndex === "number" &&
    Number.isInteger(chosenIndex) &&
    chosenIndex >= 0 &&
    chosenIndex < item.options.length
      ? chosenIndex
      : null;

  const correctOption = item.options[item.answerIndex];
  const correctReason = correctOption?.reason ?? "";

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
      feedback: `No answer given. The grammatical rewrite is ${item.answer}. ${correctReason}`,
    };
  }

  const chosen = item.options[index] ?? null;
  // Trust the index over the failure flag: if a bank edit ever labelled the
  // grammatical option, the bank test would catch it, but the grader should
  // still agree with the item's own key.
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
      feedback: correctReason,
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
    feedback: `${chosen?.reason ?? "That rewrite is not grammatical."} The grammatical rewrite is ${item.answer}. ${correctReason}`,
  };
}
