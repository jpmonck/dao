/**
 * Exam types that are safe to send to the browser.
 *
 * `lib/exam/paper.ts` builds the marked paper on the server; these are the
 * shapes the client receives. The difference between the two is deliberate and
 * tested: the client type has no `answerIndex`, no marked answer, and no
 * dictation transcript. If a future edit adds one of those fields here, the
 * exam stops being an exam — a learner can read the key out of the page.
 *
 * Keep this module free of `node:fs` imports: client components and the timer
 * both import it.
 */

export type SectionKind = "listening" | "reading" | "writing";

export interface ClientChoiceItem {
  kind: "choice";
  /** Stable, storable id (dots, never `#`). */
  id: string;
  /** What to ask, in English. */
  prompt: string;
  /** Cloze sentence with a blank, or a line to read. Shown as-is. */
  text?: string;
  /** Same-origin recorded clip. Absent means the browser will be silent. */
  audio?: string;
  options: string[];
}

export interface ClientDictationItem {
  kind: "dictation";
  id: string;
  /** Same-origin recorded clip of the line to write. */
  audio?: string;
  /** Characters in the line, punctuation excluded. A count, not the text. */
  characters: number;
}

export type ClientPaperItem = ClientChoiceItem | ClientDictationItem;

export interface ClientPaperSection {
  kind: SectionKind;
  label: string;
  instructions: string;
  /** Time for the whole section, in seconds. */
  seconds: number;
  items: ClientPaperItem[];
}

/** How one section's scaled length compares with the real paper. */
export interface ScalingLine {
  ours: number;
  real: number;
}

export interface PaperScaling {
  listening: ScalingLine;
  reading: ScalingLine;
  writing: ScalingLine;
}

export interface ClientPaper {
  /** e.g. `hsk1-mock-a`. Deterministic: the same id is the same paper. */
  id: string;
  band: number;
  label: string;
  sections: ClientPaperSection[];
  pointsPerItem: number;
  /** 0.6, because 120/200 and 180/300 are both 60%. */
  passShare: number;
  scaling: PaperScaling;
  notes: string[];
}

export interface PaperSummary {
  id: string;
  band: number;
  variant: "a" | "b" | "c";
  label: string;
  items: number;
  seconds: number;
  sections: Array<{ kind: SectionKind; items: number; seconds: number }>;
  scaling: PaperScaling;
}

export const PASS_SHARE = 0.6;
export const MOCK_BANDS = [1, 2, 3, 4, 5, 6] as const;
export type MockBand = (typeof MOCK_BANDS)[number];
export const PAPER_VARIANTS = ["a", "b", "c"] as const;
export type PaperVariant = (typeof PAPER_VARIANTS)[number];
