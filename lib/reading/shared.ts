/**
 * Reading types and labels that both the server and the browser need.
 *
 * Kept separate from `corpus.ts` on purpose. `corpus.ts` reads the generated
 * packs from disk, so anything that imports it is server-only; a client
 * component that imported a single constant from it pulled `node:fs` into the
 * browser bundle and the page failed to build. Types and thresholds belong
 * here, where importing them is free.
 */
import { EXTENSIVE_COVERAGE, USABLE_COVERAGE, type Coverage } from './coverage';

export interface ReadingTurn {
  speaker: 'A' | 'B';
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface ProperNoun {
  hanzi: string;
  pinyin: string;
  en: string;
}

/**
 * How a text is laid out. A dialogue shows speakers; a prose passage does not.
 *
 * Both are words with coverage, so both belong in the same queue. The
 * distinction is presentation, not measurement.
 */
export type ReadingFormat = 'dialogue' | 'prose';

export interface ReadingText {
  /** The unit or library item this text was authored for; unique across the corpus. */
  id: string;
  band: number;
  title: string;
  setting: string;
  turns: ReadingTurn[];
  targetWords: string[];
  /** People and places in the text, which are not vocabulary to learn. */
  names: ProperNoun[];
  notes: string | null;
  /** Defaults to a dialogue, which is what the course corpus is. */
  format?: ReadingFormat;
  /** A whole-item translation, when the translation is not per turn. */
  translation?: string | null;
  /** The kind of text, for the queue's label (`story`, `news`, `notice`…). */
  genre?: string | null;
}

export interface ReadingEntry {
  id: string;
  band: number;
  title: string;
  setting: string;
  length: number;
  targetWords: string[];
  /** Coverage ratio (0–1) for each band in `READING_BANDS`, in that order. */
  ratios: number[];
  format: ReadingFormat;
  genre: string | null;
}

export interface RankedText extends ReadingText {
  coverage: Coverage;
  /** Character count, for "a 90-character dialogue". */
  length: number;
}

export interface GlossaryEntry {
  text: string;
  pinyin?: string;
  gloss?: string;
  count: number;
  /** The lexicon row, when the word is in the syllabus at all. */
  wordId?: string;
  band?: number;
  unitId?: string;
}

export interface ReadingTokenView {
  text: string;
  /** `name` is a proper noun: shown, but not counted as vocabulary. */
  kind: 'word' | 'char' | 'name' | 'other';
  known: boolean;
  /** Pinyin for unknown tokens, when the lexicon has it. */
  pinyin?: string;
  /** Short gloss for unknown tokens. */
  gloss?: string;
}

/**
 * One sentence of a text that has committed audio.
 *
 * `index` is the item-wide sentence index, the same number the generator used
 * in `readSentenceKey(itemId, index)`. `file` is the resolved clip, or `null`
 * when it was never generated — the player says so rather than pretending a
 * browser voice is the recording.
 */
export interface ReadingSentenceView {
  index: number;
  text: string;
  file: string | null;
  tokens: ReadingTokenView[];
}

export interface ReadingTurnView {
  speaker: 'A' | 'B';
  pinyin: string;
  en: string;
  tokens: ReadingTokenView[];
  /** Sentence-aligned tokens, present when the item has a reading audio track. */
  sentences?: ReadingSentenceView[];
}

export interface ReadingAudioView {
  talker: string;
  label: string;
  voice: string;
  /** Total sentences in the item. */
  sentences: number;
  /** Sentences with no committed clip. */
  missing: number;
}

export interface ReadingView {
  text: ReadingText;
  /** The proper nouns the text uses, glossed once. */
  names: ProperNoun[];
  coverage: Coverage;
  turns: ReadingTurnView[];
  /** Unknown words in the text, with the gloss the reader will need. */
  glossary: GlossaryEntry[];
  /** Present for graded library items, whose sentences have committed audio. */
  audio?: ReadingAudioView;
}

export const READING_BANDS = [1, 2, 3, 4, 5, 6, 7] as const;

export type ReadingBand = (typeof READING_BANDS)[number];

export function isReadingBand(value: unknown): value is ReadingBand {
  return READING_BANDS.includes(value as ReadingBand);
}

export function bandLabel(band: number): string {
  return band === 7 ? 'HSK 7–9' : `HSK ${band}`;
}

/** Coverage labels, so the page and the tests agree on what 95% is called. */
export const COVERAGE_COPY = {
  extensive: {
    label: 'Extensive',
    note: `At ${Math.round(EXTENSIVE_COVERAGE * 100)}% or more you can read this for pleasure; unknown words come from context.`,
  },
  usable: {
    label: 'Readable',
    note: `At ${Math.round(USABLE_COVERAGE * 100)}–${Math.round(EXTENSIVE_COVERAGE * 100)}% you can read this with some support.`,
  },
  study: {
    label: 'Study',
    note: `Below ${Math.round(USABLE_COVERAGE * 100)}% this is a vocabulary exercise, not reading.`,
  },
} as const;
