/**
 * The graded reading passages, levelled by measurement rather than by assertion.
 *
 * A passage declares its text, its translation and its questions; it does not
 * declare its band. The band is the lowest one at which the passage clears 95%
 * coverage against the syllabus vocabulary, computed here from the same
 * tokeniser and coverage rules the reading library uses. That way "graded text"
 * is a fact about the passage rather than a label on it, and a passage that
 * drifts above its band — because someone added a hard sentence — moves band
 * instead of quietly becoming unreadable.
 *
 * Server-side only: it reads the word list and the passage file from disk.
 * Types and arithmetic live in `passage-shared.ts`, which the browser imports.
 */
import fs from "node:fs";
import path from "node:path";

import { getWords } from "@/lib/content/load";
import { buildLexicon, segment } from "@/lib/reading/segment";
import {
  USABLE_COVERAGE,
  measureCoverage,
  vocabularyThroughBand,
} from "@/lib/reading/coverage";
import { READING_BANDS } from "@/lib/reading/shared";
import {
  READING_PASSAGE_CHARS,
  countReadingCharacters,
  readingAllowanceMs,
  type ReadingNameView,
  type ReadingPassageView,
  type ReadingQuestionView,
} from "@/lib/reading/passage-shared";

export {
  READING_FAIL,
  READING_MIN_SECONDS,
  READING_PASS,
  READING_PASSAGE_CHARS,
  READING_PASSAGE_SECONDS,
  READING_QUESTIONS,
  READING_SENTENCES_POINT,
  countReadingCharacters,
  formatClock,
  readingAllowanceMs,
  readingFloorMs,
  readingSittingMeetsBar,
  readingSittingTooFast,
  type ReadingNameView,
  type ReadingPassageView,
  type ReadingQuestionView,
} from "@/lib/reading/passage-shared";

const PASSAGES_PATH = path.join(process.cwd(), "content", "reading", "passages.json");

interface PassageFile {
  id?: unknown;
  title?: unknown;
  setting?: unknown;
  hanzi?: unknown;
  en?: unknown;
  names?: unknown;
  notes?: unknown;
  questions?: unknown;
}

let cache: ReadingPassageView[] | null = null;

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function parseQuestions(raw: unknown, passageId: string): ReadingQuestionView[] {
  if (!Array.isArray(raw)) return [];
  const questions: ReadingQuestionView[] = [];
  raw.forEach((entry, index) => {
    if (typeof entry !== "object" || entry === null) return;
    const record = entry as Record<string, unknown>;
    const prompt = asString(record.prompt).trim();
    const options = Array.isArray(record.options)
      ? record.options.filter((option): option is string => typeof option === "string")
      : [];
    const answer = record.answer;
    if (!prompt || options.length !== 4) return;
    if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer > 3) return;
    const keyWords = Array.isArray(record.keyWords)
      ? record.keyWords.filter((word): word is string => typeof word === "string")
      : [];
    questions.push({
      id: `${passageId}.q${index + 1}`,
      prompt,
      options,
      answer,
      because: asString(record.because).trim(),
      keyWords,
    });
  });
  return questions;
}

function parseNames(raw: unknown): ReadingNameView[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
    .map((entry) => ({
      hanzi: asString(entry.hanzi),
      pinyin: asString(entry.pinyin),
      en: asString(entry.en),
    }))
    .filter((name) => name.hanzi.length > 0);
}

export function readingPassages(): ReadingPassageView[] {
  if (cache) return cache;

  let files: PassageFile[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(PASSAGES_PATH, "utf8")) as { passages?: unknown };
    files = Array.isArray(parsed.passages) ? (parsed.passages as PassageFile[]) : [];
  } catch {
    files = [];
  }

  const words = getWords();
  const lexicon = buildLexicon(
    words.map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
  );

  const passages: ReadingPassageView[] = [];
  const seen = new Set<string>();

  for (const file of files) {
    const id = asString(file.id).trim();
    const hanzi = asString(file.hanzi);
    if (!id || !hanzi.trim() || seen.has(id)) continue;
    seen.add(id);

    const names = parseNames(file.names);
    const tokens = segment(hanzi, lexicon, new Set(names.map((name) => name.hanzi)));
    const coverage = READING_BANDS.map((band) =>
      measureCoverage(tokens, vocabularyThroughBand(words, band)).ratio,
    );

    // The band is the first one that clears the reading library's own "usable"
    // threshold; a passage nobody can read at any band keeps the last one.
    let band = READING_BANDS[READING_BANDS.length - 1];
    const found = READING_BANDS.findIndex((_, index) => coverage[index]! >= USABLE_COVERAGE);
    if (found >= 0) band = READING_BANDS[found]!;

    const characters = countReadingCharacters(hanzi);
    passages.push({
      id,
      title: asString(file.title, id),
      setting: asString(file.setting),
      paragraphs: hanzi
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean),
      en: asString(file.en),
      names,
      characters,
      allowanceMs: readingAllowanceMs(characters),
      band,
      coverage,
      questions: parseQuestions(file.questions, id),
    });
  }

  cache = passages.filter((passage) => passage.questions.length > 0 && passage.characters > 0);
  return cache;
}

export interface PassageReadiness {
  /** Passages that meet every content rule the evidence depends on. */
  usable: ReadingPassageView[];
  /** Passages that exist but are too short to carry the milestone. */
  short: ReadingPassageView[];
  /** Longest passage in the corpus, for the page to state. */
  longest: number;
  /** The bar the drill is written against. */
  required: number;
}

/**
 * Which passages can carry `reading.sentences`.
 *
 * A passage under 300 characters cannot: the milestone is a claim about 300
 * characters, and a 250-character passage would be a different, easier test with
 * the same name. Filtering here rather than in the page means the drill cannot
 * be pointed at an ineligible passage by a URL.
 */
export function readingReadiness(): PassageReadiness {
  const passages = readingPassages();
  const usable = passages.filter((passage) => passage.characters >= READING_PASSAGE_CHARS);
  return {
    usable,
    short: passages.filter((passage) => passage.characters < READING_PASSAGE_CHARS),
    longest: passages.reduce((longest, passage) => Math.max(longest, passage.characters), 0),
    required: READING_PASSAGE_CHARS,
  };
}

export function findReadingPassage(id: string | undefined): ReadingPassageView | null {
  if (!id) return null;
  const { usable } = readingReadiness();
  return usable.find((passage) => passage.id === id) ?? null;
}
