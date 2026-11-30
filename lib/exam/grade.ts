/**
 * Server-side marking for a fixed mock paper.
 *
 * The browser posts `{ paperId, responses }`; the route recomposes the same
 * deterministic paper and grades it here. The answer key never leaves the
 * server before submission, and grading stays stateless: no account, no
 * database, no per-sitting server state. A reload cannot change a mark because
 * there is nothing to reload on the server side — the responses are the input.
 *
 * Dictation is marked at 80% of characters, matching the drift-tolerant rule
 * the runner used before: a written line with one character wrong is usually
 * still the right line.
 */
import { gradeDictation } from "@/lib/drills/dictation-grade";

import type { Paper, PaperItem } from "./paper";
import { scorePaper, type PaperScore } from "./score";
import type { SectionKind } from "./types";

export const DICTATION_PASS_SHARE = 0.8;

export interface ItemOutcome {
  id: string;
  kind: "choice" | "dictation";
  correct: boolean;
  /** What the learner submitted, or null when the item was left blank. */
  given: string | null;
  /** The marked answer, revealed only after submission. */
  expected: string;
  /** For a choice item: which option was right. Present only after marking. */
  correctIndex?: number;
  /** For a choice item: the option list, so the review can name the right one. */
  options?: string[];
  /** For a dictation item: what the learner's characters scored, 0–1. */
  characterShare?: number;
  /** The Chinese line, revealed after submission for review. */
  sourceText?: string;
  pinyin?: string;
  en?: string;
}

export interface ExamGrade extends PaperScore {
  paperId: string;
  band: number;
  items: ItemOutcome[];
}

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function outcomeOf(item: PaperItem, raw: unknown): ItemOutcome {
  const text = asText(raw);
  if (item.kind === "dictation") {
    const graded = gradeDictation(
      { hanzi: item.hanzi, charPinyin: item.charPinyin },
      text,
    );
    return {
      id: item.id,
      kind: "dictation",
      correct: graded.score >= DICTATION_PASS_SHARE,
      given: text.length > 0 ? text : null,
      expected: item.hanzi,
      characterShare: graded.score,
      sourceText: item.hanzi,
      pinyin: item.pinyin,
      en: item.en,
    };
  }

  const index = text.trim().length === 0 ? Number.NaN : Number(text);
  const correct = Number.isInteger(index) && index === item.answerIndex;
  return {
    id: item.id,
    kind: "choice",
    correct,
    given: text.length > 0 ? text : null,
    expected: item.options[item.answerIndex] ?? "",
    correctIndex: item.answerIndex,
    options: item.options,
    sourceText: item.sourceText,
    pinyin: item.pinyin,
    en: item.en,
  };
}

/** Mark every response against the recomposed paper. Unknown ids are ignored. */
export function gradeSubmission(
  paper: Paper,
  responses: Readonly<Record<string, unknown>>,
): ExamGrade {
  const items: ItemOutcome[] = [];
  const results = new Map<string, boolean>();

  for (const section of paper.sections) {
    for (const item of section.items) {
      const outcome = outcomeOf(item, responses[item.id]);
      items.push(outcome);
      results.set(item.id, outcome.correct);
    }
  }

  const score = scorePaper(paper, results);
  return {
    paperId: paper.id,
    band: paper.band,
    items,
    ...score,
  };
}

/** Section kinds in the order the paper presented them, for attempt history. */
export function sectionKinds(paper: Paper): SectionKind[] {
  return paper.sections.map((section) => section.kind);
}
