/**
 * A practice paper, assembled from material the course already teaches.
 *
 * What this is: the same three skills the exam tests — listening, reading,
 * writing — in the same section shape, drawn from the HSK corpus and the
 * authored dialogues, scored out of a pass mark set at 60%.
 *
 * What this is not: an official paper. There is no licensed past paper in this
 * repository, and inventing one would be worse than saying so. The item counts
 * are smaller than the real test, the pictures and the essay prompts are absent,
 * and nothing here has been validated against a live cohort. The one thing
 * carried over faithfully is the arithmetic: both the 200-point and 300-point
 * exams pass at 120 and 180, which is 60% of the maximum either way.
 *
 * Server-side only: it reads the packs from disk.
 */
import type { HskBand } from "@/content/schema";
import { generateDictation } from "@/lib/drills/dictation";
import { generateExercises } from "@/lib/drills/grammar";
import { generateListening } from "@/lib/drills/listening";

export type SectionKind = "listening" | "reading" | "writing";

export interface ChoiceItem {
  kind: "choice";
  id: string;
  /** Text to show, or the English gloss for a cloze item. */
  prompt: string;
  /** Sentence with a blank, for cloze items. Shown as-is. */
  text?: string;
  /** What to play for a listening item. */
  audio?: string;
  options: string[];
  answerIndex: number;
  /** Pinyin for the audio, revealed in the review after the paper. */
  pinyin?: string;
  en?: string;
}

export interface DictationItemPaper {
  kind: "dictation";
  id: string;
  hanzi: string;
  pinyin: string;
  en: string;
  charPinyin: Record<string, string>;
}

export type PaperItem = ChoiceItem | DictationItemPaper;

export interface PaperSection {
  kind: SectionKind;
  label: string;
  instructions: string;
  /** Time for the whole section, in seconds. */
  seconds: number;
  items: PaperItem[];
}

export interface Paper {
  band: HskBand;
  label: string;
  sections: PaperSection[];
  /** Points per item, so the total is `items * pointsPerItem`. */
  pointsPerItem: number;
  /** 0.6 for every band, because 120/200 and 180/300 are both 60%. */
  passShare: number;
  notes: string[];
}

const BANDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

function isBand(value: number): value is HskBand {
  return BANDS.includes(value);
}

/**
 * Section sizes.
 *
 * They grow with the band the way the real exam does, but stay small enough to
 * finish in a sitting: this is a diagnostic, not a four-hour ordeal.
 */
function sizesFor(band: HskBand): { listening: number; reading: number; writing: number } {
  if (band === 1) return { listening: 6, reading: 6, writing: 0 };
  if (band === 2) return { listening: 8, reading: 8, writing: 0 };
  if (band <= 4) return { listening: 8, reading: 8, writing: 3 };
  if (band <= 6) return { listening: 8, reading: 10, writing: 3 };
  return { listening: 8, reading: 10, writing: 3 };
}

const SECONDS_PER_ITEM: Record<SectionKind, number> = {
  // Listening: one play plus thinking time. The real exam moves faster, which
  // is itself a reason not to hand a beginner the real pace on day one.
  listening: 40,
  reading: 60,
  writing: 75,
};

const LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7–9",
};

export interface BuildPaperOptions {
  band: HskBand;
  seed: number;
}

export function buildPaper(options: BuildPaperOptions): Paper {
  const band = isBand(options.band) ? options.band : 1;
  const sizes = sizesFor(band);
  const seed = Math.trunc(Number(options.seed)) || 1;

  const sections: PaperSection[] = [];

  // Listening: hear a line, choose the meaning. The audio is the line itself,
  // so every item is a sentence the course taught.
  const listening = generateListening({
    band,
    count: sizes.listening,
    seed: seed * 13 + 1,
    kind: "audio",
  });
  if (listening.length > 0) {
    sections.push({
      kind: "listening",
      label: "Listening",
      instructions:
        "Each item plays once. Choose the English that matches what you heard. You may not replay: the real exam does not let you either.",
      seconds: SECONDS_PER_ITEM.listening * listening.length,
      items: listening.map((item) => ({
        kind: "choice" as const,
        id: item.id,
        prompt: "What did you hear?",
        audio: item.hanzi,
        options: item.options,
        answerIndex: item.answerIndex,
        pinyin: item.pinyin,
        en: item.en,
      })),
    });
  }

  // Reading: fill the blank in an official example sentence, and top the section
  // up with meaning-first items when the grammar corpus cannot supply enough
  // cloze blanks at this band. A section that quietly shrinks because the
  // generator ran dry would make one band's paper easier than another's.
  const cloze = generateExercises({ band, count: sizes.reading, seed: seed * 17 + 5 }).filter(
    (exercise) => exercise.kind === "cloze",
  );
  const readingItems: ChoiceItem[] = [];
  for (const exercise of cloze) {
    if (exercise.kind !== "cloze") continue;
    const answerIndex = exercise.options.indexOf(exercise.answer);
    // An option list that does not contain its own answer is a bug in the
    // generator; drop the item rather than ship an unanswerable question.
    if (answerIndex < 0) continue;
    readingItems.push({
      kind: "choice",
      id: exercise.id,
      prompt: exercise.prompt,
      text: exercise.text,
      options: exercise.options,
      answerIndex,
      en: exercise.prompt,
    });
  }

  if (readingItems.length < sizes.reading) {
    const topUp = generateListening({
      band,
      count: sizes.reading - readingItems.length,
      seed: seed * 23 + 7,
      kind: "meaning",
    });
    for (const item of topUp) {
      readingItems.push({
        kind: "choice",
        id: `rd-${item.id}`,
        prompt: "Which Chinese says this?",
        text: undefined,
        options: item.options,
        answerIndex: item.answerIndex,
        pinyin: item.pinyin,
        en: item.en,
      });
    }
  }

  if (readingItems.length > 0) {
    sections.push({
      kind: "reading",
      label: "Reading",
      instructions: "Choose the answer that fits each sentence or matches each meaning.",
      seconds: SECONDS_PER_ITEM.reading * readingItems.length,
      items: readingItems.slice(0, sizes.reading),
    });
  }

  // Writing: dictation. This is a real exam task at HSK 1 and 2 (write the
  // characters for what you hear); from HSK 3 the exam asks for a composition,
  // which no automatic scorer here can mark.
  if (sizes.writing > 0) {
    const dictation = generateDictation({ band, count: sizes.writing, seed: seed * 19 + 11 });
    if (dictation.length > 0) {
      sections.push({
        kind: "writing",
        label: "Writing",
        instructions:
          "Listen and write the line in characters. Scored on characters, not on punctuation.",
        seconds: SECONDS_PER_ITEM.writing * dictation.length,
        items: dictation.map((item) => ({
          kind: "dictation" as const,
          id: item.id,
          hanzi: item.hanzi,
          pinyin: item.pinyin,
          en: item.en,
          charPinyin: item.charPinyin,
        })),
      });
    }
  }

  const notes = [
    "This is a practice paper built from this course's own material, not an official HSK paper. The section shape and the 60% pass mark follow the real exam; the item counts are smaller, and there are no picture tasks.",
  ];
  if (band <= 2) {
    notes.push(
      "HSK 1 and 2 have no writing section. Dictation is included here anyway because writing what you hear is the fastest way to expose a listening problem, and the real exam at these levels still asks you to recognise every character you read.",
    );
  } else {
    notes.push(
      "From HSK 3 the real writing section asks for a short composition or a picture description. Dictation is standing in for it: it tests characters and control, not organisation, and it cannot mark an essay.",
    );
  }
  notes.push(
    "Listening items may not be replayed. That is deliberate — replaying is a different skill, and the drill at /drills/listening is where you should practise it.",
  );

  return {
    band,
    label: LABELS[band] ?? `Band ${band}`,
    sections,
    pointsPerItem: 1,
    passShare: 0.6,
    notes,
  };
}

export function paperItemCount(paper: Paper): number {
  return paper.sections.reduce((total, section) => total + section.items.length, 0);
}

export function paperSeconds(paper: Paper): number {
  return paper.sections.reduce((total, section) => total + section.seconds, 0);
}
