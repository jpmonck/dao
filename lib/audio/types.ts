import type { HskBand } from "@/content/schema";

/**
 * Audio lesson timeline contract.
 *
 * A lesson is a flat, time-addressed list of segments. The same timeline drives:
 *   - browser speech synthesis (works with no API keys),
 *   - pre-generated Azure/ElevenLabs audio (one file per `audioKey`),
 *   - the visual stage (hanzi, pinyin, gloss, tone contour, countdown).
 *
 * A segment is either something to hear (`speak`), something to read (`display`),
 * or a gap in which the learner must respond (`expect`).
 */

export type LessonSectionId =
  | "warmup"
  | "ear"
  | "mouth"
  | "tone"
  | "chunk"
  | "exchange"
  | "recall"
  | "close";

export type SegmentKind =
  | "scene"
  | "narrate"
  | "model"
  | "prompt"
  | "pause"
  | "reveal"
  | "repeat"
  | "contrast"
  | "toneTrial"
  | "chunk"
  | "exchange"
  | "recall"
  | "summary"
  | "beat";

export type VisualKind =
  | "scene"
  | "word"
  | "sentence"
  | "tone"
  | "choice"
  | "summary"
  | "none";

export interface ToneChoice {
  id: string;
  label: string;
  tone: 0 | 1 | 2 | 3 | 4;
  hint?: string;
}

/** Input accepted by the builder; id/atMs/section are assigned by the timeline. */
export interface AudioSegmentInput {
  kind: SegmentKind;
  durationMs?: number;
  speaker?: "narrator" | "tutor" | "learner";
  speak?: SpeakSpec;
  display?: VisualCue;
  prompt?: string;
  expect?: ExpectSpec;
  toneTemplate?: number[];
  audioKey?: string;
  isCheckpoint?: boolean;
}

export interface VisualCue {
  kind: VisualKind;
  hanzi?: string;
  pinyin?: string;
  gloss?: string;
  scene?: string;
  /** Single character to feature large, used by tone and character drills. */
  character?: string;
  tone?: 0 | 1 | 2 | 3 | 4;
  hint?: string;
  /** When false, the stage hides the answer until the reveal segment. */
  showAnswer?: boolean;
}

export interface SpeakSpec {
  text: string;
  /** 0.5 = slow and clear, 1 = normal. */
  rate?: number;
  /**
   * Language of the spoken text. Narrator instructions are `en`; every
   * Mandarin model/prompt/answer is `zh`. Defaults to `zh`.
   */
  lang?: "zh" | "en";
  /** Provider voice hint; the client falls back to any voice for `lang`. */
  role?: "narrator" | "tutor" | "learner";
}

export interface ExpectSpec {
  /** How long the learner gets to answer once the prompt has finished. */
  responseMs: number;
  /**
   * Time consumed by the spoken prompt before the response window opens.
   * The builder fills this automatically; the player uses it so the countdown
   * does not start while the question is still being asked.
   */
  leadMs?: number;
  /** Correct answer text, used for reveal + self-check. */
  answer?: string;
  pinyin?: string;
  gloss?: string;
  /** For tone identification trials. */
  tone?: 0 | 1 | 2 | 3 | 4;
  choices?: ToneChoice[];
}

export interface AudioSegment {
  id: string;
  section: LessonSectionId;
  kind: SegmentKind;
  atMs: number;
  durationMs: number;
  speaker: "narrator" | "tutor" | "learner";
  speak?: SpeakSpec;
  display?: VisualCue;
  /** English instruction: "Say: I drink tea." */
  prompt?: string;
  expect?: ExpectSpec;
  /**
   * Normalized 0..1 pitch points for the tone template visualization.
   * This is a *template*, not a measurement of the learner's audio.
   */
  toneTemplate?: number[];
  /** Stable cache key. Two segments with the same key share one audio file. */
  audioKey?: string;
  /** True for the segment that should autoplay when the learner presses play. */
  isCheckpoint?: boolean;
}

export interface LessonSection {
  id: LessonSectionId;
  label: string;
  startMs: number;
  endMs: number;
}

export interface LessonTarget {
  wordId: string;
  hanzi: string;
  pinyin: string;
  gloss: string;
  tone: 0 | 1 | 2 | 3 | 4;
}

export interface LessonScript {
  id: string;
  unitId: string;
  band: HskBand;
  title: string;
  subtitle: string;
  scenario: string;
  goal: string;
  canDo: string[];
  totalMs: number;
  sections: LessonSection[];
  segments: AudioSegment[];
  targets: LessonTarget[];
  grammar: Array<{ id: string; title: string; pattern: string | null; example: string | null }>;
  /** Cache manifest: audioKey -> absolute or relative audio URL. */
  audio?: Record<string, string>;
}

export const TONE_TEMPLATES: Record<0 | 1 | 2 | 3 | 4, number[]> = {
  0: [0.45, 0.42, 0.4, 0.38, 0.36],
  1: [0.9, 0.9, 0.89, 0.88, 0.88],
  2: [0.32, 0.36, 0.45, 0.6, 0.78],
  3: [0.5, 0.34, 0.2, 0.4, 0.62],
  4: [0.92, 0.78, 0.55, 0.3, 0.14],
};

export function toneTemplate(tone: 0 | 1 | 2 | 3 | 4): number[] {
  return TONE_TEMPLATES[tone];
}

export function segmentIndexAt(segments: AudioSegment[], ms: number): number {
  if (segments.length === 0) return -1;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (segments[mid].atMs <= ms) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
