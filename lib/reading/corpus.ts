/**
 * The reading library: the authored dialogues, levelled by what a learner can
 * actually read rather than by what band they were written for.
 *
 * `/immerse` used to be a curated link list. This is the other half of that
 * page — a queue of text that exists in the repository, ranked by measured
 * coverage against a stated vocabulary list, so "is this readable for me" has
 * an answer instead of a star rating.
 *
 * The corpus is 175 unit dialogues (about 16,600 characters) plus the
 * deliberate graded library, which was authored against a band rather than a
 * unit. It is the part of the library that can be levelled exactly. Native
 * material has to be indexed, and that is a different job.
 */
import { getDialoguePacks } from "@/lib/content/dialogues";
import { getCharacterRow, getWords } from "@/lib/content/load";
import type { Word } from "@/content/schema";
import { readingAudioForItem, readingSentences } from "@/lib/audio/reading-audio";
import { libraryItems } from "./library";
import {
  USABLE_COVERAGE,
  measureCoverage,
  vocabularyThroughBand,
  type Coverage,
  type KnownVocabulary,
} from "./coverage";
import { buildLexicon, segment, type Lexicon } from "./segment";
import {
  READING_BANDS,
  type RankedText,
  type ReadingAudioView,
  type ReadingEntry,
  type ReadingText,
  type ReadingTokenView,
  type ReadingTurnView,
  type ReadingView,
} from "./shared";

export {
  COVERAGE_COPY,
  READING_BANDS,
  bandLabel,
  isReadingBand,
  type RankedText,
  type ReadingBand,
  type ReadingAudioView,
  type ReadingEntry,
  type ReadingSentenceView,
  type ReadingText,
  type ReadingTokenView,
  type ReadingTurn,
  type ReadingTurnView,
  type ReadingView,
} from "./shared";

interface Corpus {
  texts: ReadingText[];
  words: Word[];
  lexicon: Lexicon;
}

let cache: Corpus | null = null;

function corpus(): Corpus {
  if (cache) return cache;
  const words = getWords();
  const texts: ReadingText[] = [];
  for (const pack of getDialoguePacks()) {
    for (const dialogue of pack.dialogues) {
      if (!dialogue.unitId || dialogue.turns.length === 0) continue;
      texts.push({
        id: dialogue.unitId,
        band: Number(pack.band) || 1,
        title: dialogue.title,
        setting: dialogue.setting,
        turns: dialogue.turns.map((turn) => ({
          speaker: turn.speaker,
          hanzi: turn.hanzi,
          pinyin: turn.pinyin,
          en: turn.en,
        })),
        targetWords: dialogue.targetWords ?? [],
        names: dialogue.names ?? [],
        notes: dialogue.notes ?? null,
        format: "dialogue",
        genre: "dialogue",
      });
    }
  }
  // The deliberate graded corpus. Each paragraph is one turn so the reader, the
  // tokeniser and the coverage figure are the same code path as a dialogue;
  // `format: "prose"` is what stops the reader printing a speaker.
  for (const item of libraryItems()) {
    texts.push({
      id: item.id,
      band: item.band,
      title: item.title,
      setting: item.setting,
      turns: item.paragraphs.map((paragraph) => ({
        speaker: "A",
        hanzi: paragraph,
        pinyin: "",
        en: "",
      })),
      targetWords: [],
      names: item.names,
      notes: item.notes,
      format: "prose",
      translation: item.en,
      genre: item.genre,
    });
  }
  cache = {
    texts,
    words,
    lexicon: buildLexicon(words.map((word) => ({ hanzi: word.hanzi, frequency: word.frequency }))),
  };
  return cache;
}

/** The vocabulary list a band selection implies, named so the UI can state it. */
export function knownVocabulary(band: number): KnownVocabulary {
  return vocabularyThroughBand(corpus().words, band);
}

export function corpusSize(): {
  texts: number;
  /** Authored unit dialogues. */
  dialogues: number;
  /** Standalone graded pieces (the library). */
  graded: number;
  characters: number;
  words: number;
} {
  const { texts, words } = corpus();
  const graded = texts.filter((text) => text.format === "prose").length;
  return {
    texts: texts.length,
    dialogues: texts.length - graded,
    graded,
    characters: texts.reduce(
      (sum, text) => sum + text.turns.reduce((count, turn) => count + [...turn.hanzi].length, 0),
      0,
    ),
    words: words.length,
  };
}

function textBody(text: ReadingText): string {
  return text.turns.map((turn) => turn.hanzi).join("\n");
}

const nameSets = new WeakMap<ReadingText, ReadonlySet<string>>();

/** The proper nouns of one text, as the segmenter wants them. */
function nameSet(text: ReadingText): ReadonlySet<string> {
  const cached = nameSets.get(text);
  if (cached) return cached;
  const set = new Set(text.names.map((noun) => noun.hanzi));
  nameSets.set(text, set);
  return set;
}

/**
 * Every text, measured against a vocabulary band.
 *
 * Ranking is by coverage first, then by band: among texts the learner can read,
 * prefer the harder one. Coverage is what decides readability; band only breaks
 * ties between texts that are equally readable, and putting band first would
 * serve the easiest thing in the corpus forever.
 */
export function rankReading(band: number): {
  queue: RankedText[];
  study: RankedText[];
  band: number;
} {
  const { texts, lexicon } = corpus();
  const known = knownVocabulary(band);

  const measured: RankedText[] = texts.map((text) => ({
    ...text,
    coverage: measureCoverage(segment(textBody(text), lexicon, nameSet(text)), known),
    length: [...textBody(text)].filter((character) => character.trim().length > 0).length,
  }));

  const queue = measured
    .filter((text) => text.coverage.ratio >= USABLE_COVERAGE)
    .sort(
      (a, b) => b.coverage.ratio - a.coverage.ratio || b.band - a.band || a.id.localeCompare(b.id),
    );
  const study = measured
    .filter((text) => text.coverage.ratio < USABLE_COVERAGE)
    .sort((a, b) => b.coverage.ratio - a.coverage.ratio || a.band - b.band);

  return { queue, study, band };
}

/**
 * One text, tokenised and annotated for a reader at a given band.
 *
 * The text is measured with the same rules as the queue, so a dialogue that says
 * 96% here does not say 91% on the list.
 */
/**
 * The gloss for a hanzi, which is not always one syllabus row.
 *
 * 花 is two rows in the syllabus: the flower (w00358) and the verb "to spend"
 * (w00357), both huā. The reader first looked up a single row and printed its
 * leading sense, so 农民没有花力气就得到一只兔子 glossed 花 as "flower". A gloss is a
 * dictionary entry, not a translation of this sentence, and a dictionary lists
 * the senses; merging rows that share a hanzi *and* a reading gives both
 * without pretending the app resolved the ambiguity. Rows that differ in
 * reading (行 háng / xíng) stay separate, because one pinyin cannot label both.
 */
function sensesByHanzi(words: readonly Word[]): Map<string, string> {
  const merged = new Map<string, { pinyin: string; meanings: string[] }>();
  for (const word of words) {
    const existing = merged.get(word.hanzi);
    if (!existing) {
      merged.set(word.hanzi, { pinyin: word.pinyin, meanings: [...word.meanings] });
      continue;
    }
    if (existing.pinyin !== word.pinyin) continue;
    // Each row contributes its first two senses. A single row with two senses
    // (等 "to wait; and so on") keeps both; two rows with one each (花 flower /
    // 花 to spend) both survive the cap, which a flat slice of the first row
    // would have dropped the second of.
    for (const meaning of word.meanings.slice(0, 2)) {
      if (!existing.meanings.includes(meaning)) existing.meanings.push(meaning);
    }
  }
  const glosses = new Map<string, string>();
  for (const [hanzi, { meanings }] of merged) {
    const shown = meanings.slice(0, 3).join("; ");
    if (shown.length > 0) glosses.set(hanzi, shown);
  }
  return glosses;
}

/**
 * The band a text was written for, without measuring it.
 *
 * The reader defaults to a text's own band: a Band 7 chengyu opened from the
 * queue used to render at Band 1, where it is 60% coverage, and the page then
 * told the reader "below 95% this is a vocabulary exercise" about a text that
 * measures 100% at the level it was authored for. `?band=` still overrides —
 * the point of the band switcher is to read one text at another level.
 */
export function textBand(id: string): number | null {
  const text = corpus().texts.find((candidate) => candidate.id === id);
  return text ? text.band : null;
}

export function readText(id: string, band: number): ReadingView | null {
  const { texts, lexicon, words } = corpus();
  const text = texts.find((candidate) => candidate.id === id);
  if (!text) return null;

  const known = knownVocabulary(band);
  const body = textBody(text);
  const coverage = measureCoverage(segment(body, lexicon, nameSet(text)), known);

  const byHanzi = new Map<string, Word>();
  for (const word of words) if (!byHanzi.has(word.hanzi)) byHanzi.set(word.hanzi, word);
  const senses = sensesByHanzi(words);

  const annotate = (token: {
    text: string;
    kind: "word" | "char" | "name" | "other";
  }): ReadingTokenView => {
    if (token.kind === "other") return { text: token.text, kind: "other", known: true };
    if (token.kind === "name") {
      const noun = text.names.find((candidate) => candidate.hanzi === token.text);
      return {
        text: token.text,
        kind: "name",
        known: true,
        pinyin: noun?.pinyin,
        gloss: noun?.en,
      };
    }
    const isKnown =
      token.kind === "word" ? known.words.has(token.text) : known.characters.has(token.text);
    if (isKnown) return { text: token.text, kind: token.kind, known: true };
    const word = byHanzi.get(token.text);
    if (word) {
      return {
        text: token.text,
        kind: token.kind,
        known: false,
        pinyin: word.pinyin,
        gloss: senses.get(word.hanzi) ?? word.meanings[0] ?? "",
      };
    }
    const character = getCharacterRow(token.text);
    return {
      text: token.text,
      kind: token.kind,
      known: false,
      pinyin: character?.pinyin ?? undefined,
      gloss: character?.gloss ?? undefined,
    };
  };

  const turns: ReadingTurnView[] = [];
  let sentenceCursor = 0;

  for (const turn of text.turns) {
    const tokens = segment(turn.hanzi, lexicon, nameSet(text)).map(annotate);
    if (text.format !== "prose") {
      turns.push({ speaker: turn.speaker, pinyin: turn.pinyin, en: turn.en, tokens });
      continue;
    }

    const sentences = readingSentences(turn.hanzi).map((sentence) => {
      const index = sentenceCursor;
      sentenceCursor += 1;
      return {
        index,
        text: sentence,
        file: null as string | null,
        tokens: segment(sentence, lexicon, nameSet(text)).map(annotate),
      };
    });
    turns.push({ speaker: turn.speaker, pinyin: turn.pinyin, en: turn.en, tokens, sentences });
  }

  let audio: ReadingAudioView | undefined;
  if (text.format === "prose" && sentenceCursor > 0) {
    const resolved = readingAudioForItem(text.id, sentenceCursor);
    for (const turn of turns) {
      for (const sentence of turn.sentences ?? []) {
        sentence.file = resolved.files[sentence.index] ?? null;
      }
    }
    audio = {
      talker: resolved.talker,
      label: resolved.label,
      voice: resolved.voice,
      sentences: sentenceCursor,
      missing: resolved.missing,
    };
  }

  const glossary = coverage.unknown.map((entry) => {
    const word = byHanzi.get(entry.text);
    if (word) {
      return {
        text: entry.text,
        pinyin: word.pinyin,
        gloss: senses.get(word.hanzi) ?? word.meanings[0] ?? "",
        count: entry.count,
        wordId: word.id,
        band: word.band,
        unitId: word.unitId,
      };
    }
    // A character the syllabus never lists as a word: shown for reference, but
    // there is nothing to put in a review deck for it.
    const character = getCharacterRow(entry.text);
    return {
      text: entry.text,
      pinyin: character?.pinyin ?? undefined,
      gloss: character?.gloss ?? undefined,
      count: entry.count,
    };
  });

  return { text, names: text.names, coverage, turns, glossary, audio };
}

/**
 * The whole library measured at every band, for the browser.
 *
 * Every text times 7 bands is a few thousand numbers: small enough to ship to the
 * client so choosing a band is instant, and cheap enough to compute once per
 * process. The alternative — measuring in the browser — would mean shipping the
 * 10,896 word lexicon with the page.
 */
export function readingTable(): ReadingEntry[] {
  const { texts, lexicon } = corpus();
  return texts.map((text) => {
    const body = textBody(text);
    const tokens = segment(body, lexicon, nameSet(text));
    return {
      id: text.id,
      band: text.band,
      title: text.title,
      setting: text.setting,
      length: [...body].filter((character) => character.trim().length > 0).length,
      targetWords: text.targetWords,
      format: text.format ?? "dialogue",
      genre: text.genre ?? null,
      ratios: READING_BANDS.map(
        (band) => measureCoverage(tokens, knownVocabulary(band)).ratio,
      ),
    };
  });
}
