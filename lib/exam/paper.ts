/**
 * Fixed mock papers, assembled from material the course already teaches.
 *
 * What this is: three stable papers per band for bands 1–6, in the same three
 * skills the exam tests — listening, reading, writing — with the exam's shape
 * and its 60% pass mark. A paper id (`hsk4-mock-b`) always resolves to the same
 * items: selection is by sorted source key, never by `Math.random()` and never
 * by the clock. Two independent calls in a test, a request and a deploy all get
 * the same paper for the same content revision.
 *
 * What this is not: an official paper. There is no licensed past paper in this
 * repository, and inventing one would be worse than saying so. The item counts
 * are scaled down and the picture tasks are absent. The proportions are the
 * exam's; the length is not. Both facts are in `notes` and are shown in the UI.
 *
 * Server-side only: it reads the content packs from disk. The browser receives
 * `ClientPaper`, which has no answer key.
 */
import type { HskBand } from "@/content/schema";
import { getWords } from "@/lib/content/load";
import {
  loadDialogueAudioManifest,
  parseDialogueTurnKey,
} from "@/lib/audio/dialogue-audio";
import { generateDictation } from "@/lib/drills/dictation";
import { generateExercises, type ClozeExercise } from "@/lib/drills/grammar";
import { generateListening, type ListeningItem } from "@/lib/drills/listening";
import { measureCoverage, vocabularyThroughBand } from "@/lib/reading/coverage";
import { buildLexicon, segment } from "@/lib/reading/segment";
import {
  MOCK_BANDS,
  PAPER_VARIANTS,
  PASS_SHARE,
  type ClientDictationItem,
  type ClientPaper,
  type ClientPaperItem,
  type ClientPaperSection,
  type MockBand,
  type PaperScaling,
  type PaperSummary,
  type PaperVariant,
  type SectionKind,
} from "./types";

export type {
  ClientChoiceItem,
  ClientDictationItem,
  ClientPaper,
  ClientPaperItem,
  ClientPaperSection,
  PaperScaling,
  PaperSummary,
  SectionKind,
} from "./types";

export interface ChoiceItem {
  kind: "choice";
  id: string;
  prompt: string;
  text?: string;
  audio?: string;
  options: string[];
  /** Marked on the server. Never present in `toClientPaper` output. */
  answerIndex: number;
  /** The source sentence, for the vocabulary ratchet. Server-only. */
  sourceText: string;
  /** Stable source identity, used by tests to prove papers are disjoint. */
  sourceKey: string;
  pinyin?: string;
  en?: string;
}

export interface DictationItemPaper extends ClientDictationItem {
  /** The line to write. Server-only; the browser never receives it before grading. */
  hanzi: string;
  pinyin: string;
  en: string;
  /** Character to pinyin, used for homophone feedback after grading. */
  charPinyin: Record<string, string>;
  sourceKey: string;
}

export type PaperItem = ChoiceItem | DictationItemPaper;

export interface PaperSection {
  kind: SectionKind;
  label: string;
  instructions: string;
  seconds: number;
  items: PaperItem[];
}

export interface Paper {
  id: string;
  band: MockBand;
  variant: PaperVariant;
  label: string;
  sections: PaperSection[];
  pointsPerItem: number;
  passShare: number;
  scaling: PaperScaling;
  notes: string[];
}

const BAND_LABEL: Record<MockBand, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
};

/**
 * Scaled section sizes. They keep the real paper's proportions but fit in one
 * sitting. `REAL_SIZES` is the reference and is also printed in the UI, so the
 * scaling is stated rather than implied.
 */
const SIZES: Record<MockBand, { listening: number; reading: number; writing: number }> = {
  1: { listening: 9, reading: 9, writing: 0 },
  2: { listening: 10, reading: 8, writing: 0 },
  3: { listening: 12, reading: 12, writing: 4 },
  4: { listening: 10, reading: 12, writing: 6 },
  5: { listening: 12, reading: 14, writing: 4 },
  6: { listening: 12, reading: 16, writing: 4 },
};

const REAL_SIZES: Record<MockBand, { listening: number; reading: number; writing: number }> = {
  1: { listening: 20, reading: 20, writing: 0 },
  2: { listening: 25, reading: 20, writing: 0 },
  3: { listening: 30, reading: 30, writing: 10 },
  4: { listening: 25, reading: 30, writing: 15 },
  5: { listening: 30, reading: 35, writing: 10 },
  6: { listening: 30, reading: 40, writing: 10 },
};

/** One play plus thinking time. Disclosed in the notes; the real pace is faster. */
const SECONDS_PER_ITEM: Record<SectionKind, number> = {
  listening: 40,
  reading: 60,
  writing: 75,
};

const PAPER_ID = /^hsk([1-6])-mock-([abc])$/;

export const PAPER_IDS: readonly string[] = MOCK_BANDS.flatMap((band) =>
  PAPER_VARIANTS.map((variant) => `hsk${band}-mock-${variant}`),
);

export function parsePaperId(value: string): { band: MockBand; variant: PaperVariant } | null {
  const match = PAPER_ID.exec(value);
  if (!match) return null;
  const band = Number(match[1]) as MockBand;
  const variant = match[2] as PaperVariant;
  if (!(MOCK_BANDS as readonly number[]).includes(band)) return null;
  if (!(PAPER_VARIANTS as readonly string[]).includes(variant)) return null;
  return { band, variant };
}

export function paperIdFor(band: MockBand, variant: PaperVariant): string {
  return `hsk${band}-mock-${variant}`;
}

function scalingFor(band: MockBand): PaperScaling {
  const ours = SIZES[band];
  const real = REAL_SIZES[band];
  return {
    listening: { ours: ours.listening, real: real.listening },
    reading: { ours: ours.reading, real: real.reading },
    writing: { ours: ours.writing, real: real.writing },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function secondsFor(kind: SectionKind, items: number): number {
  return items * SECONDS_PER_ITEM[kind];
}

function pad(index: number): string {
  return String(index + 1).padStart(2, "0");
}

function compareLines(a: ListeningItem, b: ListeningItem): number {
  return (
    a.unitId.localeCompare(b.unitId) ||
    a.turnIndex - b.turnIndex ||
    a.hanzi.localeCompare(b.hanzi, "zh")
  );
}

// ---------------------------------------------------------------------------
// Vocabulary ratchet
// ---------------------------------------------------------------------------

/**
 * The band's own taught vocabulary, measured with the app's existing coverage
 * machinery rather than a second segmenter.
 *
 * A paper item is admissible only when every Chinese character in it tokenises
 * against words taught up to and including this band. The grammar corpus can
 * still surface a city name or a later-band word in an official example; those
 * items are dropped rather than shown to a learner who has not met the word.
 */
function vocabularyGate(band: MockBand): (text: string) => boolean {
  const words = getWords();
  const known = vocabularyThroughBand(words, band);
  const lexicon = buildLexicon(words.filter((word) => word.band <= band));
  return (text: string): boolean => {
    if (!/[\u3400-\u9fff]/.test(text)) return true;
    return measureCoverage(segment(text, lexicon), known).unknown.length === 0;
  };
}

// ---------------------------------------------------------------------------
// Dictation audio
// ---------------------------------------------------------------------------

let dialogueAudioByTextCache: Map<string, string> | null = null;

/**
 * Recorded clip for a dictation line, keyed by unit and exact text.
 *
 * `generateDictation` does not carry a turn index, so the manifest is re-keyed
 * by the line it rendered. No audio is synthesised here: a missing clip stays
 * missing, and the UI says the line will be silent.
 */
function dialogueAudioByText(): Map<string, string> {
  if (dialogueAudioByTextCache) return dialogueAudioByTextCache;
  const map = new Map<string, string>();
  for (const [key, entry] of Object.entries(loadDialogueAudioManifest().entries)) {
    const parsed = parseDialogueTurnKey(key);
    if (!parsed) continue;
    const textKey = `${parsed.unitId}\u0000${entry.text}`;
    if (!map.has(textKey)) map.set(textKey, entry.file);
  }
  dialogueAudioByTextCache = map;
  return map;
}

function dictationAudio(unitId: string, hanzi: string): string | undefined {
  return dialogueAudioByText().get(`${unitId}\u0000${hanzi}`);
}

// ---------------------------------------------------------------------------
// Pools
// ---------------------------------------------------------------------------

interface BandPool {
  listening: ListeningItem[];
  cloze: ClozeExercise[];
  dictation: ReturnType<typeof generateDictation>;
}

const poolCache = new Map<MockBand, BandPool>();
const paperCache = new Map<string, Paper>();

function poolFor(band: MockBand): BandPool {
  const cached = poolCache.get(band);
  if (cached) return cached;

  const gate = vocabularyGate(band);

  // The audio direction is the listening section. All available recorded lines
  // are the pool; the paper takes a disjoint slice per variant.
  const listening = generateListening({
    band: band as HskBand,
    count: 400,
    seed: band * 7_919 + 11,
    kind: "audio",
  })
    .filter((item) => Boolean(item.audio) && gate(item.hanzi))
    .sort(compareLines);

  // Dictation is short→long. Reserving these lines first means the same line is
  // never a listening item as well, so the three papers and the three sections
  // do not repeat material.
  const dictation = generateDictation({
    band: band as HskBand,
    count: 40,
    seed: band * 104_729 + 7,
  })
    .filter((item) => gate(item.hanzi))
    .sort((a, b) => a.length - b.length || a.hanzi.localeCompare(b.hanzi, "zh"));

  const reserved = new Set(dictation.map((item) => `${item.unitId}\u0000${item.hanzi}`));
  const listeningFree = listening.filter((item) => !reserved.has(`${item.unitId}\u0000${item.hanzi}`));

  const cloze = generateExercises({
    band: band as HskBand,
    count: 200,
    seed: band * 15_485_863 + 13,
  })
    .filter((exercise): exercise is ClozeExercise => {
      if (exercise.kind !== "cloze") return false;
      // A blank's options must be the taught word itself. A stray option label
      // leaked into the corpus ("3卖") would be visually obvious and worthless
      // as a distractor, so an item with any non-Hanzi option is dropped.
      if (!exercise.options.every((option) => /^[\u3400-\u9fff]+$/u.test(option))) {
        return false;
      }
      return gate(exercise.text) && exercise.options.every((option) => gate(option));
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const pool: BandPool = { listening: listeningFree, cloze, dictation };
  poolCache.set(band, pool);
  return pool;
}

// ---------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------

function notesFor(band: MockBand): string[] {
  const ours = SIZES[band];
  const real = REAL_SIZES[band];
  const notes = [
    "This is a practice paper built from this course's own material, not an official HSK paper. The section shape and the 60% pass mark follow the real exam; the item counts are scaled down, and there are no picture tasks.",
    `This paper has ${ours.listening} listening, ${ours.reading} reading and ${ours.writing} writing items. The real ${BAND_LABEL[band]} paper has ${real.listening} listening, ${real.reading} reading and ${real.writing} writing items. The proportions are the exam's; the length is not.`,
    "Listening audio is the course's recorded dialogue, played once. Replaying is not part of the exam.",
    "The clock runs per section and does not pause; closing the tab does not stop it. Running out of time locks the section and moves on.",
    "Your answers are marked on the server when you submit, so this page does not contain the answer key.",
  ];
  if (band <= 2) {
    notes.push(
      "HSK 1 and 2 have no writing section in the real exam, so this paper has none either. Dictation practice lives at /drills/dictation.",
    );
  } else {
    notes.push(
      `From HSK 3 the real writing section asks for a composition or a picture description. This paper uses dictation instead: it tests characters and control, not organisation, and it cannot mark an essay.`,
    );
  }
  return notes;
}

function buildFromPool(
  id: string,
  band: MockBand,
  variant: PaperVariant,
  index: number,
  pool: BandPool,
): Paper {
  const sizes = SIZES[band];
  const letters = sizes.writing * PAPER_VARIANTS.length;

  if (pool.dictation.length < letters) {
    throw new Error(
      `${id}: band ${band} needs ${letters} dictation lines for three papers but has ${pool.dictation.length}`,
    );
  }

  // Dictation: one contiguous, length-ordered block per paper.
  const dictation = pool.dictation.slice(index * sizes.writing, (index + 1) * sizes.writing);

  const listeningNeed = sizes.listening * PAPER_VARIANTS.length;
  if (pool.listening.length < listeningNeed) {
    throw new Error(
      `${id}: band ${band} needs ${listeningNeed} listening lines but has ${pool.listening.length}`,
    );
  }

  // Listening and reading top-up draw from the same line pool, but never the
  // same line: listening takes the first block, reading meaning items the rest.
  const listeningAssigned: ListeningItem[][] = [[], [], []];
  for (let position = 0; position < listeningNeed; position += 1) {
    listeningAssigned[position % PAPER_VARIANTS.length]!.push(pool.listening[position]!);
  }
  listeningAssigned.forEach((list) => list.sort(compareLines));

  // Cloze items are spread round-robin so no variant gets the easy half of the
  // grammar corpus. Extra cloze beyond a section's size is dropped, not packed.
  const clozeAssigned: ClozeExercise[][] = [[], [], []];
  pool.cloze.forEach((exercise, position) => {
    clozeAssigned[position % PAPER_VARIANTS.length]!.push(exercise);
  });
  clozeAssigned.forEach((list) => {
    list.sort((a, b) => a.id.localeCompare(b.id));
    list.splice(sizes.reading);
  });

  // Fill each reading section to size with meaning items from lines the
  // listening sections did not use.
  const meaningPool = pool.listening.slice(listeningNeed);
  const meaningAssigned: ListeningItem[][] = [[], [], []];
  const deficit = clozeAssigned.map((list) => sizes.reading - list.length);
  let cursor = 0;
  while (deficit.some((value) => value > 0)) {
    let progressed = false;
    for (let paper = 0; paper < PAPER_VARIANTS.length; paper += 1) {
      if (deficit[paper]! <= 0) continue;
      const line = meaningPool[cursor];
      if (!line) {
        throw new Error(
          `${id}: band ${band} cannot fill the reading section with taught vocabulary (needs ${deficit.reduce(
            (sum, value) => sum + value,
            0,
          )} more meaning items)`,
        );
      }
      meaningAssigned[paper]!.push(line);
      deficit[paper] -= 1;
      cursor += 1;
      progressed = true;
    }
    if (!progressed) break;
  }
  meaningAssigned.forEach((list) => list.sort(compareLines));

  const sections: PaperSection[] = [];

  const listening = listeningAssigned[index]!;
  sections.push({
    kind: "listening",
    label: "Listening",
    instructions:
      "Each item plays once. Choose the English that matches what you heard. You may not replay: the real exam does not let you either.",
    seconds: secondsFor("listening", listening.length),
    items: listening.map((item, position) => ({
      kind: "choice",
      id: `${id}.l.${pad(position)}`,
      prompt: "What did you hear?",
      audio: item.audio,
      options: item.options,
      answerIndex: item.answerIndex,
      sourceText: item.hanzi,
      sourceKey: `line:${item.unitId}:${item.turnIndex}`,
      pinyin: item.pinyin,
      en: item.en,
    })),
  });

  const readingItems: PaperItem[] = [];
  for (const exercise of clozeAssigned[index]!) {
    const answerIndex = exercise.options.indexOf(exercise.answer);
    if (answerIndex < 0) {
      throw new Error(`${id}: cloze item ${exercise.id} does not contain its own answer`);
    }
    readingItems.push({
      kind: "choice",
      id: `${id}.r.${pad(readingItems.length)}`,
      prompt: exercise.prompt,
      text: exercise.text,
      options: exercise.options,
      answerIndex,
      sourceText: exercise.exampleZh,
      sourceKey: `cloze:${exercise.id}`,
      en: exercise.prompt,
    });
  }
  for (const line of meaningAssigned[index]!) {
    readingItems.push({
      kind: "choice",
      id: `${id}.r.${pad(readingItems.length)}`,
      prompt: "What does this say?",
      text: line.hanzi,
      options: line.options,
      answerIndex: line.answerIndex,
      sourceText: line.hanzi,
      sourceKey: `line:${line.unitId}:${line.turnIndex}`,
      pinyin: line.pinyin,
      en: line.en,
    });
  }
  if (readingItems.length !== sizes.reading) {
    throw new Error(`${id}: reading section has ${readingItems.length} items, expected ${sizes.reading}`);
  }
  sections.push({
    kind: "reading",
    label: "Reading",
    instructions:
      "Choose the word that fills each blank, or the English meaning of each sentence.",
    seconds: secondsFor("reading", readingItems.length),
    items: readingItems,
  });

  if (sizes.writing > 0) {
    const writing = dictation.map((item, position) => ({
      kind: "dictation" as const,
      id: `${id}.w.${pad(position)}`,
      audio: dictationAudio(item.unitId, item.hanzi),
      characters: item.length,
      hanzi: item.hanzi,
      pinyin: item.pinyin,
      en: item.en,
      charPinyin: item.charPinyin,
      sourceKey: `dict:${item.unitId}:${item.hanzi}`,
    }));
    sections.push({
      kind: "writing",
      label: "Writing",
      instructions:
        "Listen and write the line in characters. Scored on characters, not on punctuation. The line can be replayed.",
      seconds: secondsFor("writing", writing.length),
      items: writing,
    });
  }

  return {
    id,
    band,
    variant,
    label: `${BAND_LABEL[band]} · Mock ${variant.toUpperCase()}`,
    sections,
    pointsPerItem: 1,
    passShare: PASS_SHARE,
    scaling: scalingFor(band),
    notes: notesFor(band),
  };
}

/**
 * Build one fixed paper. Memoised per process, because the grade route and the
 * page build the same id within one request. `resetPaperCache` exists so a test
 * can prove determinism across genuinely independent calls.
 */
export function buildPaper(id: string): Paper {
  const cached = paperCache.get(id);
  if (cached) return cached;
  const parsed = parsePaperId(id);
  if (!parsed) throw new Error(`Unknown paper id: ${id}`);
  const index = PAPER_VARIANTS.indexOf(parsed.variant);
  const paper = buildFromPool(id, parsed.band, parsed.variant, index, poolFor(parsed.band));
  paperCache.set(id, paper);
  return paper;
}

export function resetPaperCache(): void {
  paperCache.clear();
  poolCache.clear();
  dialogueAudioByTextCache = null;
}

// ---------------------------------------------------------------------------
// Client payload
// ---------------------------------------------------------------------------

function clientItem(item: PaperItem): ClientPaperItem {
  if (item.kind === "dictation") {
    // Only what the runner needs to play the line and size the input. The text,
    // pinyin and gloss stay on the server until the paper is marked.
    return {
      kind: "dictation",
      id: item.id,
      audio: item.audio,
      characters: item.characters,
    } satisfies ClientDictationItem;
  }
  return {
    kind: "choice",
    id: item.id,
    prompt: item.prompt,
    text: item.text,
    audio: item.audio,
    options: item.options,
  };
}

/** The one function allowed to cross the network boundary with a paper. */
export function toClientPaper(paper: Paper): ClientPaper {
  return {
    id: paper.id,
    band: paper.band,
    label: paper.label,
    sections: paper.sections.map(
      (section): ClientPaperSection => ({
        kind: section.kind,
        label: section.label,
        instructions: section.instructions,
        seconds: section.seconds,
        items: section.items.map(clientItem),
      }),
    ),
    pointsPerItem: paper.pointsPerItem,
    passShare: paper.passShare,
    scaling: paper.scaling,
    notes: paper.notes,
  };
}

// ---------------------------------------------------------------------------
// Summaries
// ---------------------------------------------------------------------------

export function paperSummary(id: string): PaperSummary {
  const parsed = parsePaperId(id);
  if (!parsed) throw new Error(`Unknown paper id: ${id}`);
  const sizes = SIZES[parsed.band];
  const sections = [
    { kind: "listening" as const, items: sizes.listening },
    { kind: "reading" as const, items: sizes.reading },
    ...(sizes.writing > 0 ? [{ kind: "writing" as const, items: sizes.writing }] : []),
  ].map((section) => ({
    ...section,
    seconds: secondsFor(section.kind, section.items),
  }));
  return {
    id,
    band: parsed.band,
    variant: parsed.variant,
    label: `${BAND_LABEL[parsed.band]} · Mock ${parsed.variant.toUpperCase()}`,
    items: sections.reduce((sum, section) => sum + section.items, 0),
    seconds: sections.reduce((sum, section) => sum + section.seconds, 0),
    sections,
    scaling: scalingFor(parsed.band),
  };
}

export function paperSummaries(): PaperSummary[] {
  return PAPER_IDS.map(paperSummary);
}

export function paperItemCount(paper: Paper): number {
  return paper.sections.reduce((total, section) => total + section.items.length, 0);
}

export function paperSeconds(paper: Paper): number {
  return paper.sections.reduce((total, section) => total + section.seconds, 0);
}

/** Used by the paper tests to state the scaling in the same unit as the page. */
export function scalingPercent(value: { ours: number; real: number }): number {
  if (value.real === 0) return 0;
  return clamp(Math.round((value.ours / value.real) * 100), 0, 100);
}
