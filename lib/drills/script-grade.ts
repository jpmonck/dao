/**
 * Grading for the character drills.
 *
 * The only piece that needs real logic is the reading: a learner can type the
 * tone as a mark (mǎ), a digit (ma3) or not at all (ma), and those are three
 * different answers — a wrong *syllable* means the character was not recognised,
 * while a right syllable with the wrong tone means it was recognised and the
 * tone was not stored. They need different practice, so the grader keeps them
 * apart.
 *
 * Everything else is a multiple-choice index, and is graded by comparing it.
 */

import { analyzeSyllable } from "@/lib/content/pinyin";

export type ReadingVerdict = "right" | "tone" | "syllable" | "empty";

export interface Reading {
  /** Letters only, with ü written as v: lüè -> lve. */
  plain: string;
  /** 0 is the neutral tone. */
  tone: 0 | 1 | 2 | 3 | 4;
}

/**
 * Parse a typed reading.
 *
 * Accepts either notation, mixed case, and spaces or hyphens inside an answer
 * that should be one syllable. Returns null when there is nothing to grade.
 */
export function parseReading(input: string): Reading | null {
  const clean = (input ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFC")
    .replace(/[\s'’\-]/g, "");
  if (!clean) return null;

  const numbered = /^([a-zü:]+)([1-5])$/.exec(clean);
  let tone: 0 | 1 | 2 | 3 | 4;
  let letters: string;
  if (numbered) {
    letters = numbered[1]!;
    const digit = Number(numbered[2]);
    tone = (digit === 5 ? 0 : digit) as 0 | 1 | 2 | 3 | 4;
  } else {
    letters = clean;
    tone = 0;
  }

  const analysed = analyzeSyllable(letters.replace(/u:/g, "v"));
  // A digit and a tone mark are the same statement; the digit wins because the
  // letters are then unmarked by definition.
  const finalTone = numbered ? tone : analysed.tone;
  if (!analysed.plain) return null;
  return { plain: analysed.plain, tone: finalTone };
}

export interface ReadingGrade {
  verdict: ReadingVerdict;
  typed: Reading | null;
  /** The accepted readings, for the reveal. */
  accepted: string[];
}

/**
 * Grade a typed reading against every reading the syllabus attests.
 *
 * Any attested reading is correct. 了 is le in 为了 and liǎo in 了解, and a
 * recognition test that only accepts one of them is testing the dictionary
 * rather than the learner.
 */
export function gradeReading(accepted: readonly string[], typed: string): ReadingGrade {
  const parsed = parseReading(typed);
  const readings = accepted
    .map((reading) => parseReading(reading))
    .filter((reading): reading is Reading => reading !== null);

  if (!parsed) {
    return { verdict: "empty", typed: null, accepted: [...accepted] };
  }
  if (readings.some((reading) => reading.plain === parsed.plain && reading.tone === parsed.tone)) {
    return { verdict: "right", typed: parsed, accepted: [...accepted] };
  }
  if (readings.some((reading) => reading.plain === parsed.plain)) {
    return { verdict: "tone", typed: parsed, accepted: [...accepted] };
  }
  return { verdict: "syllable", typed: parsed, accepted: [...accepted] };
}

/** One answered recognition item, for the session summary. */
export interface RecognitionResult {
  hanzi: string;
  reading: ReadingGrade;
  glossRight: boolean;
  /** Both halves right: the milestone asks for pinyin *and* a usable gloss. */
  correct: boolean;
}

export function gradeRecognition(
  prompt: { hanzi: string; readings: readonly string[]; glossOptions: readonly string[]; glossIndex: number },
  typedPinyin: string,
  glossPicked: number | null,
): RecognitionResult {
  const reading = gradeReading(prompt.readings, typedPinyin);
  const glossRight = glossPicked !== null && glossPicked === prompt.glossIndex;
  return {
    hanzi: prompt.hanzi,
    reading,
    glossRight,
    correct: reading.verdict === "right" && glossRight,
  };
}

/** One answered decomposition item. Either half can be missing from the data. */
export interface DecompositionResult {
  hanzi: string;
  meaningRight: boolean | null;
  soundRight: boolean | null;
  /** The milestone counts the meaning part: "name the semantic radical". */
  correct: boolean;
}

export function gradeDecomposition(
  prompt: {
    hanzi: string;
    meaning: { index: number } | null;
    sound: { index: number } | null;
  },
  meaningPicked: number | null,
  soundPicked: number | null,
): DecompositionResult {
  const meaningRight =
    prompt.meaning === null ? null : meaningPicked !== null && meaningPicked === prompt.meaning.index;
  const soundRight =
    prompt.sound === null ? null : soundPicked !== null && soundPicked === prompt.sound.index;
  return {
    hanzi: prompt.hanzi,
    meaningRight,
    soundRight,
    correct: meaningRight === true,
  };
}
