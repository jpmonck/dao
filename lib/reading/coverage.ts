/**
 * How much of a text a learner can already read.
 *
 * Coverage is the fraction of running words that are known, which is the number
 * the reading literature uses: at 95% a learner meets about one unknown word in
 * twenty and can read without help; at 98% reading is extensive and the unknown
 * words are learned from context.
 *
 * Two honest choices here:
 *
 * 1. **Tokens, not characters.** Coverage counts segmented words, so a learner
 *    who knows 学 and 生 but not 学生 does not get credit for the word.
 * 2. **The figure is a measurement, not an estimate dressed up as one.** It is
 *    computed against a specific vocabulary list. Say which one, or the number
 *    means nothing.
 */
import { contentTokens, segment, type Lexicon, type Token } from "./segment";

/** Below this, a text is study material, not reading. */
export const USABLE_COVERAGE = 0.95;

/** At or above this, reading is extensive: unknown words are learned from context. */
export const EXTENSIVE_COVERAGE = 0.98;

export type ReadingFit = "extensive" | "usable" | "study";

export interface UnknownToken {
  text: string;
  count: number;
}

export interface Coverage {
  /** Words and characters in the text. Punctuation is not counted. */
  total: number;
  known: number;
  /** known / total, 0–1. Zero for a text with no words at all. */
  ratio: number;
  /** Distinct unknown words, most frequent first. */
  unknown: UnknownToken[];
  fit: ReadingFit;
}

export function classifyCoverage(ratio: number): ReadingFit {
  if (ratio >= EXTENSIVE_COVERAGE) return "extensive";
  if (ratio >= USABLE_COVERAGE) return "usable";
  return "study";
}

export interface KnownVocabulary {
  words: ReadonlySet<string>;
  characters: ReadonlySet<string>;
}

/**
 * Measure coverage of already-segmented tokens.
 *
 * A word counts as known when it is in the vocabulary. A single character counts
 * as known when the learner's vocabulary contains it as a word or as a component
 * of a word they know — someone who knows 学生 knows 学 and 生.
 */
export function measureCoverage(tokens: readonly Token[], known: KnownVocabulary): Coverage {
  const content = contentTokens(tokens);
  const unknownCounts = new Map<string, number>();
  let knownCount = 0;

  for (const token of content) {
    const isKnown =
      token.kind === "word" ? known.words.has(token.text) : known.characters.has(token.text);
    if (isKnown) {
      knownCount += 1;
      continue;
    }
    unknownCounts.set(token.text, (unknownCounts.get(token.text) ?? 0) + 1);
  }

  const total = content.length;
  const ratio = total === 0 ? 0 : knownCount / total;
  const unknown = [...unknownCounts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

  return { total, known: knownCount, ratio, unknown, fit: classifyCoverage(ratio) };
}

/** Coverage of raw text, segmenting first. */
export function coverageOf(text: string, lexicon: Lexicon, known: KnownVocabulary): Coverage {
  return measureCoverage(segment(text, lexicon), known);
}

/**
 * The vocabulary a learner has if they know every word up to and including a
 * band.
 *
 * This is the only baseline the app can state without guessing: a band means a
 * syllabus list, and the list is in the repository. Using "words you have
 * reviewed" as well is the next step, but it needs evidence the reader can show.
 */
export function vocabularyThroughBand(
  words: ReadonlyArray<{ hanzi: string; band: number }>,
  band: number,
): KnownVocabulary {
  const known = new Set<string>();
  const characters = new Set<string>();
  for (const word of words) {
    if (word.band > band) continue;
    known.add(word.hanzi);
    for (const character of word.hanzi) characters.add(character);
  }
  return { words: known, characters };
}
