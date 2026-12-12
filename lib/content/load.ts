import fs from "node:fs";
import path from "node:path";

import { grammarTitle } from "@/lib/grammar/display";
import type {
  CharacterEntry,
  GrammarPoint,
  HskBand,
  SpineManifest,
  Task,
  Topic,
  Unit,
  Word,
} from "@/content/schema";
import {
  buildLessonScript,
  chooseOpening,
  scriptAudioKeys,
  scriptCharacterCount,
} from "@/lib/audio/build-lesson";
import { audioForKeys, audioIndex } from "@/lib/audio/manifest";
import { fitSectionsToSegments, fitSegmentsToAudio } from "@/lib/audio/timing";
import { lessonMinutes, measurableLesson } from "@/lib/audio/length";
import { contentSignature } from "@/lib/content/content-signature";
import { getDialogue } from "@/lib/content/dialogues";

export { getDialogue, hasDialogue, dialogueCount } from "@/lib/content/dialogues";
export type { Dialogue, DialogueTurn } from "@/lib/content/dialogues";
import type { LessonScript } from "@/lib/audio/types";

/**
 * Server-side loader for the generated HSK spine.
 *
 * Generated packs are plain JSON so they can also be shipped to a CDN or a
 * database later without changing call sites. Everything is memoised per
 * process; the packs are immutable between builds.
 *
 * Do not import this from a client component. Use the API routes or pass the
 * data from a server component.
 */

const GENERATED = path.join(process.cwd(), "content", "generated");

let cache: {
  words: Word[];
  characters: CharacterEntry[];
  grammar: GrammarPoint[];
  tasks: Task[];
  topics: Topic[];
  units: Unit[];
  manifest: SpineManifest;
  wordsById: Map<string, Word>;
  wordsByUnit: Map<string, Word[]>;
  grammarById: Map<string, GrammarPoint>;
  unitById: Map<string, Unit>;
  unitsByBand: Map<number, Unit[]>;
} | null = null;

/** Content fingerprint the current cache was built from; dev-only reload. */
let cacheStamp = 0;

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(GENERATED, name), "utf8")) as T;
}

function load() {
  if (cache && contentSignature() === cacheStamp) return cache;

  const words = readJson<Word[]>("words.json");
  const characters = readJson<CharacterEntry[]>("characters.json");
  const grammar = readJson<GrammarPoint[]>("grammar.json");
  const tasks = readJson<Task[]>("tasks.json");
  const topics = readJson<Topic[]>("topics.json");
  const units = readJson<Unit[]>("units.json");
  const manifest = readJson<SpineManifest>("manifest.json");

  const wordsById = new Map(words.map((w) => [w.id, w]));

  // The spine's unit lists are the teaching order; words.json is not. Sorting
  // here rather than rewriting the pack keeps the file diff small and makes the
  // "syllabus order" promise in `getWords` true: unit 1 opens on 你好, not 爱.
  const unitIndex = new Map(units.map((unit) => [unit.id, unit.index]));
  const wordRank = new Map<string, number>();
  for (const unit of units) {
    unit.wordIds.forEach((id, position) => wordRank.set(id, position));
  }
  words.sort(
    (a, b) =>
      a.band - b.band ||
      (unitIndex.get(a.unitId) ?? 0) - (unitIndex.get(b.unitId) ?? 0) ||
      (wordRank.get(a.id) ?? 0) - (wordRank.get(b.id) ?? 0) ||
      a.id.localeCompare(b.id),
  );

  const wordsByUnit = new Map<string, Word[]>();
  for (const word of words) {
    const list = wordsByUnit.get(word.unitId) ?? [];
    list.push(word);
    wordsByUnit.set(word.unitId, list);
  }
  const grammarById = new Map(grammar.map((g) => [g.id, g]));
  const unitById = new Map(units.map((u) => [u.id, u]));
  const unitsByBand = new Map<number, Unit[]>();
  for (const unit of units) {
    const list = unitsByBand.get(unit.band) ?? [];
    list.push(unit);
    unitsByBand.set(unit.band, list);
  }

  cacheStamp = contentSignature();
  cache = {
    words,
    characters,
    grammar,
    tasks,
    topics,
    units,
    manifest,
    wordsById,
    wordsByUnit,
    grammarById,
    unitById,
    unitsByBand,
  };
  return cache;
}

export function getManifest(): SpineManifest {
  return load().manifest;
}

export function getUnits(band?: HskBand): Unit[] {
  const { units, unitsByBand } = load();
  return band ? (unitsByBand.get(band) ?? []) : units;
}

export function getUnit(unitId: string): Unit | null {
  return load().unitById.get(unitId) ?? null;
}

export function getWord(wordId: string): Word | null {
  return load().wordsById.get(wordId) ?? null;
}

export function getWordsByIds(ids: string[]): Word[] {
  const { wordsById } = load();
  return ids.map((id) => wordsById.get(id)).filter((w): w is Word => Boolean(w));
}

/** All words in a band, in syllabus order. */
export function getWords(band?: HskBand): Word[] {
  const words = load().words;
  return band ? words.filter((word) => word.band === band) : words;
}

export function getWordsForUnit(unitId: string): Word[] {
  return load().wordsByUnit.get(unitId) ?? [];
}

export function getGrammarForUnit(unitId: string): GrammarPoint[] {
  const { unitById, grammarById } = load();
  const unit = unitById.get(unitId);
  if (!unit) return [];
  return unit.grammarIds.map((id) => grammarById.get(id)).filter((g): g is GrammarPoint => Boolean(g));
}

export function getGrammar(grammarId: string): GrammarPoint | null {
  return load().grammarById.get(grammarId) ?? null;
}

/** All official grammar points, optionally for one band. */
export function getGrammarPoints(band?: HskBand): GrammarPoint[] {
  const points = load().grammar;
  return band ? points.filter((point) => point.band === band) : points;
}

/** Units that teach a grammar point, in curriculum order. */
export function getUnitsForGrammar(grammarId: string): Unit[] {
  return load().units.filter((unit) => unit.grammarIds.includes(grammarId));
}

/**
 * Grammar points whose official examples or pattern actually contain a word.
 * A word page can then send the learner from the item to the structure that
 * uses it, instead of a generic grammar drill link.
 */
export function getGrammarForWord(hanzi: string, band?: HskBand, limit = 4): GrammarPoint[] {
  if (!hanzi) return [];
  return load()
    .grammar.filter(
      (point) =>
        (band === undefined || point.band <= band) &&
        ((point.pattern ?? "").includes(hanzi) ||
          point.examples.some((example) => example.zh.includes(hanzi))),
    )
    .sort((a, b) => b.band - a.band || b.order - a.order)
    .slice(0, limit);
}

/**
 * Review material for a unit: the most recent earlier units, newest first,
 * walking back across band boundaries.
 *
 * Prior bands matter. Band 2 unit 1 has no siblings, so a same-band-only rule
 * silently gave it no review at all — the six words a learner had just spent a
 * week on were ignored because they happened to be in band 1.
 */
export function getReviewWords(unit: Unit, limit = 6): Word[] {
  const { units } = load();
  const earlier = units
    .filter((candidate) => candidate.band < unit.band || (candidate.band === unit.band && candidate.index < unit.index))
    .sort((a, b) => b.band - a.band || b.index - a.index);

  const out: Word[] = [];
  for (const candidate of earlier) {
    const words = getWordsForUnit(candidate.id).slice().reverse();
    for (const word of words) {
      if (out.length >= limit) return out;
      out.push(word);
    }
  }
  return out;
}

/**
 * Grammar already met, for the lesson's "you have heard this before" line.
 *
 * The old rule took any point in the same band, including ones scheduled later
 * in the syllabus: the very first lesson opened by telling a beginner they had
 * heard 两点、七点零五、九点二十（分）、十点半, a table of clock forms from unit 4.
 * Review must mean *earlier units*, or the sentence is a false claim and the
 * learner's first minute is a guessing game.
 */
export function getReviewGrammar(unit: Unit, limit = 8): GrammarPoint[] {
  const { units, grammarById } = load();
  const taught = new Set<string>();
  for (const candidate of units) {
    const earlier =
      candidate.band < unit.band ||
      (candidate.band === unit.band && candidate.index < unit.index);
    if (!earlier) continue;
    for (const id of candidate.grammarIds) taught.add(id);
  }

  const pool = [...taught]
    .map((id) => grammarById.get(id))
    .filter((point): point is GrammarPoint => Boolean(point))
    .sort((a, b) => a.band - b.band || a.order - b.order);

  // Newest first: the caller wants the most recently taught point that can be
  // spoken aloud, and some points only have table-shaped examples.
  return pool.slice(-limit).reverse();
}

/**
 * Every word taught before `unit`, in syllabus order.
 *
 * Used by the lesson builder for two things it cannot guess: whether an
 * English prompt collides with a word from an earlier unit, and whether a
 * review sentence claims vocabulary the learner has not met.
 */
export function getWordsTaughtBefore(unit: Unit): Word[] {
  const { units } = load();
  const out: Word[] = [];
  for (const candidate of units) {
    const earlier =
      candidate.band < unit.band ||
      (candidate.band === unit.band && candidate.index < unit.index);
    if (!earlier) continue;
    out.push(...getWordsForUnit(candidate.id));
  }
  return out;
}

export interface BuiltLesson {
  script: LessonScript;
  audioKeys: string[];
  characterCount: number;
}

/**
 * The review line each unit opens with, sequenced across the whole syllabus.
 *
 * The line has to be one the learner has already met, so it is drawn from
 * grammar taught earlier. Choosing it inside the builder cannot see the
 * previous unit, and rotating by unit alone collided: 我哥哥是大学生。 opened
 * both Unit 8 and Unit 9, because the two units' candidate pools have different
 * lengths, so the same line landed on the same offset twice. Sequenced here,
 * each pick can skip whatever the unit before it opened with.
 */
const openingLineCache = new Map<string, { zh: string; en: string | null } | null>();

export function getOpeningLine(unitId: string): { zh: string; en: string | null } | null {
  const { units } = load();
  const target = units.findIndex((candidate) => candidate.id === unitId);
  if (target < 0) return null;

  let previous: string | null = null;
  for (let index = 0; index <= target; index += 1) {
    const unit = units[index];
    if (!unit) break;
    const cached = openingLineCache.get(unit.id);
    if (cached !== undefined) {
      previous = cached?.zh ?? null;
      continue;
    }
    const pick = chooseOpening(
      getReviewGrammar(unit),
      getWordsTaughtBefore(unit),
      unit,
      previous,
    );
    openingLineCache.set(unit.id, pick);
    previous = pick?.zh ?? null;
  }
  return openingLineCache.get(unitId) ?? null;
}

export function getLessonScript(unitId: string): BuiltLesson | null {
  const unit = getUnit(unitId);
  if (!unit) return null;
  const words = getWordsForUnit(unitId);
  const grammar = getGrammarForUnit(unitId);
  const script = buildLessonScript({
    unit,
    words,
    grammar,
    characters: load().characters,
    reviewWords: getReviewWords(unit),
    reviewGrammar: getReviewGrammar(unit),
    earlierWords: getWordsTaughtBefore(unit),
    syllabusWords: load().words,
    dialogue: getDialogue(unitId),
    openingLine: getOpeningLine(unitId),
  });
  const audioKeys = scriptAudioKeys(script);
  // Attach only the clips that actually exist. A checkout without generated
  // audio keeps `audio` undefined and the player stays on browser speech.
  const index = audioIndex();
  const audio = audioForKeys(audioKeys, index, {
    preferLocal: process.env.NODE_ENV !== "production",
  });
  if (audio) {
    script.audio = audio;
    // Now that the clips are known, schedule the lesson over their real
    // lengths. See `lib/audio/timing.ts`: the script's own durations are an
    // estimate, and an estimate cuts the last syllable off a word.
    const fit = fitSegmentsToAudio(script.segments, {
      audio,
      durations: index.durations,
    });
    if (fit.extended > 0) {
      script.segments = fit.segments;
      script.sections = fitSectionsToSegments(script.sections, fit.segments);
      script.totalMs = fit.segments.reduce(
        (end, segment) => Math.max(end, segment.atMs + Math.max(0, segment.durationMs)),
        0,
      );
    }
  }

  return {
    script,
    audioKeys,
    characterCount: scriptCharacterCount(script),
  };
}

export interface UnitSummary {
  id: string;
  band: number;
  index: number;
  title: string;
  subtitle: string;
  scenario: string;
  wordCount: number;
  grammarCount: number;
  targetMinutes: number;
  /**
   * The lesson's own length when it has been built, or null when it has not.
   *
   * `targetMinutes` is the band average; individual lessons run from 8 to 13
   * minutes inside HSK 1. A card that prints the band average next to "Unit 7"
   * while the lesson's clock reads 10:36 is a number the learner can see is
   * wrong.
   */
  measuredMinutes: number | null;
  sampleWords: Array<{ hanzi: string; pinyin: string; gloss: string }>;
}

/**
 * The lesson's length in whole minutes, or null when it does not build.
 *
 * Wrapped rather than inlined so a lesson that fails to build for one unit
 * cannot take the band page down: the card falls back to the band average, and
 * `/hsk/unit/<id>` will still report the real problem.
 */
function measuredLessonMinutes(unitId: string): number | null {
  const built = getLessonScript(unitId);
  if (!built || !measurableLesson(built.script.totalMs)) return null;
  return lessonMinutes(built.script.totalMs);
}

export function getUnitSummaries(band?: HskBand): UnitSummary[] {  return getUnits(band).map((unit) => {
    const words = getWordsForUnit(unit.id);
    return {
      id: unit.id,
      band: unit.band,
      index: unit.index,
      title: unit.title,
      subtitle: unit.subtitle,
      scenario: unit.scenario,
      wordCount: words.length,
      grammarCount: unit.grammarIds.length,
      targetMinutes: unit.targetMinutes,
      measuredMinutes: measuredLessonMinutes(unit.id),
      sampleWords: words.slice(0, 3).map((w) => ({
        hanzi: w.hanzi,
        pinyin: w.pinyin,
        gloss: w.meanings[0] ?? "",
      })),
    };
  });
}

export interface WordSearchHit {
  id: string;
  hanzi: string;
  pinyin: string;
  band: number;
  gloss: string;
  unitId: string;
}

export interface GrammarSearchHit {
  id: string;
  title: string;
  titleEnglish: string | null;
  pattern: string | null;
  band: number;
  category: string;
  example: string;
}

/**
 * Grammar search over the official titles, patterns and explanations.
 *
 * The pattern strings carry the searchable structure ("比 + adjective"), and
 * the Chinese title carries the form a learner saw in a lesson, so both are
 * matched before the longer explanation.
 */
export function searchGrammar(query: string, limit = 30): GrammarSearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const lower = q.toLowerCase();
  const hits: Array<GrammarSearchHit & { score: number }> = [];
  for (const point of load().grammar) {
    const title = point.title.toLowerCase();
    const titleEnglish = (point.titleEnglish ?? "").toLowerCase();
    const pattern = (point.pattern ?? "").toLowerCase();
    const explanation = (point.explanation ?? "").toLowerCase();
    let score = 0;
    if (title === lower) score = 100;
    else if (titleEnglish === lower) score = 95;
    else if (title.includes(lower)) score = 80;
    else if (titleEnglish.includes(lower)) score = 70;
    else if (pattern.includes(lower)) score = 60;
    else if (point.categoryEnglish.toLowerCase().includes(lower)) score = 40;
    else if (explanation.includes(lower)) score = 20;
    else continue;
    hits.push({
      id: point.id,
      title: grammarTitle(point.title),
      titleEnglish: point.titleEnglish ?? null,
      pattern: point.pattern,
      band: point.band,
      category: point.categoryEnglish,
      example: point.examples[0]?.zh ?? "",
      score,
    });
  }
  hits.sort((a, b) => b.score - a.score || a.band - b.band || a.title.localeCompare(b.title));
  return hits.slice(0, limit).map(({ score: _score, ...hit }) => hit);
}

export function searchWords(query: string, limit = 40): WordSearchHit[] {
  const q = query.trim();
  if (!q) return [];
  const { words } = load();
  const lower = q.toLowerCase();
  const hits: WordSearchHit[] = [];
  for (const word of words) {
    if (
      word.hanzi.includes(q) ||
      word.pinyin.includes(lower) ||
      word.pinyinNumeric.includes(lower) ||
      word.meanings.some((m) => m.toLowerCase().includes(lower))
    ) {
      hits.push({
        id: word.id,
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        band: word.band,
        gloss: word.meanings[0] ?? "",
        unitId: word.unitId,
      });
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

export function getCharacters(band?: HskBand): CharacterEntry[] {
  const characters = load().characters;
  return band ? characters.filter((c) => c.band === band) : characters;
}

export function getCharacter(hanzi: string): CharacterEntry | null {
  return load().characters.find((c) => c.hanzi === hanzi) ?? null;
}

// ---------------------------------------------------------------------------
// Character graph and index (scripts/build-character-graph.ts)
//
// These live outside the main cache on purpose. The character data is ~1.8 MB,
// and only the character browser needs it; loading it for every route would tax
// pages that never look at a character.
// ---------------------------------------------------------------------------

export type CharacterCue = "exact" | "syllable" | "initial" | "final" | "none";
export type ComponentRole = "semantic" | "phonetic" | "both" | "other";

export interface GraphComponent {
  char: string;
  pinyin: string | null;
  gloss: string | null;
  role: ComponentRole;
}

export interface CharacterGraphEntry {
  ids: string;
  components: GraphComponent[];
  phonetic: { char: string; cue: CharacterCue } | null;
  family: string[];
  gloss: string[];
}

/** Compact index row, in the field order written by the build script. */
export interface CharacterIndexRow {
  hanzi: string;
  pinyin: string | null;
  strokes: number | null;
  radical: string | null;
  frequencyRank: number | null;
  wordCount: number;
  band: HskBand | null;
  components: string[];
  phonetic: string | null;
  cue: CharacterCue | null;
  gloss: string;
  /** Tone-free pinyin, so "qing" finds 清 qīng. Derived at load, never shipped. */
  pinyinBare: string;
}

/**
 * "qīng" -> "qing". Learners type pinyin without tone marks, and NFD plus a
 * combining-mark strip handles every tone and the ü diaeresis in one step.
 */
export function tonelessPinyin(value: string | null): string {
  if (!value) return "";
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ü/g, "u")
    .replace(/\s+/g, "")
    .toLowerCase();
}

let characterCache: {
  graph: Record<string, CharacterGraphEntry>;
  rows: CharacterIndexRow[];
  byChar: Map<string, CharacterIndexRow>;
} | null = null;

type RawIndex = {
  fields: string[];
  counts: { characters: number; ranked: number; withStrokes: number };
  rows: Array<Array<string | number | null>>;
};

function loadCharacters() {
  if (characterCache) return characterCache;
  const graph = readJson<{ entries: Record<string, CharacterGraphEntry> }>("character-graph.json");
  const index = readJson<RawIndex>("character-index.json");
  const rows: CharacterIndexRow[] = index.rows.map((row) => {
    const pinyin = row[1] === null ? null : String(row[1]);
    return {
      hanzi: String(row[0]),
      pinyin,
      strokes: typeof row[2] === "number" ? row[2] : null,
      radical: row[3] === null ? null : String(row[3]),
      frequencyRank: typeof row[4] === "number" ? row[4] : null,
      wordCount: typeof row[5] === "number" ? row[5] : 0,
      band: typeof row[6] === "number" ? (row[6] as HskBand) : null,
      components: [...String(row[7] ?? "")],
      phonetic: row[8] === null ? null : String(row[8]),
      cue: row[9] === null ? null : (String(row[9]) as CharacterCue),
      gloss: String(row[10] ?? ""),
      pinyinBare: tonelessPinyin(pinyin),
    };
  });
  const byChar = new Map(rows.map((row) => [row.hanzi, row]));
  characterCache = { graph: graph.entries, rows, byChar };
  return characterCache;
}

export function getCharacterGraph(hanzi: string): CharacterGraphEntry | null {
  return loadCharacters().graph[hanzi] ?? null;
}

export function getCharacterRow(hanzi: string): CharacterIndexRow | null {
  return loadCharacters().byChar.get(hanzi) ?? null;
}

export function getCharacterIndexStats() {
  const { rows } = loadCharacters();
  return {
    characters: rows.length,
    ranked: rows.filter((row) => row.frequencyRank !== null).length,
    withStrokes: rows.filter((row) => row.strokes !== null).length,
    withPhonetic: rows.filter((row) => row.phonetic !== null).length,
  };
}

export interface CharacterFilter {
  band?: HskBand;
  radical?: string;
  /** Restrict to characters with a usable sound cue. */
  cue?: CharacterCue;
  offset?: number;
  limit?: number;
}

/**
 * The characters the syllabus requires by hand, in course order: band, then the
 * order of `characters.json`, which is frequency within a band.
 *
 * This is the handwriting list (1,200 characters), not every character, and not
 * the same thing as "characters you have met". The writing session works through
 * it in this order, so the order matters.
 */
export function listWritingCharacters(): Array<{
  hanzi: string;
  pinyin: string;
  band: number;
  gloss: string;
}> {
  const index = loadCharacters().byChar;
  return load()
    .characters.filter((character) => character.writing)
    .map((character) => ({
      hanzi: character.hanzi,
      pinyin: character.pinyin,
      band: character.band,
      gloss: index.get(character.hanzi)?.gloss ?? "",
    }))
    .sort((a, b) => a.band - b.band);
}

/** Frequency-ordered listing. Characters with no rank sort last. */
export function listCharacters(filter: CharacterFilter = {}) {
  const { rows } = loadCharacters();
  const matched = rows.filter((row) => {
    if (filter.band !== undefined && row.band !== filter.band) return false;
    if (filter.radical !== undefined && row.radical !== filter.radical) return false;
    if (filter.cue !== undefined && row.cue !== filter.cue) return false;
    return true;
  });
  const offset = filter.offset ?? 0;
  const limit = filter.limit ?? 120;
  return { total: matched.length, rows: matched.slice(offset, offset + limit) };
}

/** Radicals present in the index, most common first. */
export function listRadicals(): Array<{ radical: string; count: number }> {
  const { rows } = loadCharacters();
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (!row.radical) continue;
    counts.set(row.radical, (counts.get(row.radical) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([radical, count]) => ({ radical, count }))
    .sort((a, b) => b.count - a.count || a.radical.localeCompare(b.radical));
}

/** Characters that share a phonetic component, ordered by frequency. */
export function getPhoneticFamily(component: string, limit = 12): CharacterIndexRow[] {
  const { rows } = loadCharacters();
  return rows
    .filter((row) => row.phonetic === component)
    .sort(
      (a, b) =>
        (a.frequencyRank ?? Number.POSITIVE_INFINITY) -
        (b.frequencyRank ?? Number.POSITIVE_INFINITY),
    )
    .slice(0, limit);
}

export interface CharacterHit {
  hanzi: string;
  pinyin: string | null;
  gloss: string;
  band: HskBand | null;
  radical: string | null;
  frequencyRank: number | null;
  cue: CharacterCue | null;
}

/**
 * Search over every character with a recorded meaning. Scored, not filtered, so
 * an exact hanzi or exact pinyin always sorts first.
 */
export function searchCharacters(query: string, limit = 40): CharacterHit[] {
  const q = query.trim();
  if (q.length === 0) return [];
  const lower = q.toLowerCase();
  // Match how people type: no tone marks, and "v" for ü ("lv" for lǜ).
  const bare = tonelessPinyin(lower).replace(/v/g, "u");
  const { rows, byChar } = loadCharacters();

  const hit = (row: CharacterIndexRow) => ({
    hanzi: row.hanzi,
    pinyin: row.pinyin,
    gloss: row.gloss,
    band: row.band,
    radical: row.radical,
    frequencyRank: row.frequencyRank,
    cue: row.cue,
  });

  // An exact character is unambiguous; answer it directly.
  const exact = byChar.get(bare);
  if (exact) return [hit(exact), ...searchRows(rows, lower, bare, hit, limit - 1)];

  return searchRows(rows, lower, bare, hit, limit);
}

function searchRows(
  rows: CharacterIndexRow[],
  lower: string,
  bare: string,
  hit: (row: CharacterIndexRow) => CharacterHit,
  limit: number,
) {
  if (limit <= 0) return [];
  const scored: Array<CharacterHit & { score: number }> = [];
  for (const row of rows) {
    const pinyinBare = row.pinyinBare;
    const glossLower = row.gloss.toLowerCase();
    let score = 0;
    if (pinyinBare === bare) score = 90;
    else if (pinyinBare.startsWith(bare)) score = 70;
    else if (glossLower.startsWith(lower)) score = 60;
    else if (glossLower.includes(lower)) score = 40;
    else if ((row.radical ?? "") === bare) score = 80;
    else if (row.components.some((part) => part === bare)) score = 50;
    else continue;
    scored.push({ ...hit(row), score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      (a.frequencyRank ?? Number.POSITIVE_INFINITY) -
        (b.frequencyRank ?? Number.POSITIVE_INFINITY),
  );
  return scored.slice(0, limit).map(({ score: _score, ...rest }) => rest);
}

/** Words in the spine that contain this character, most frequent first. */
export function getWordsForCharacter(hanzi: string, limit = 24): Word[] {
  return load()
    .words.filter((word) => word.chars.includes(hanzi))
    .sort(
      (a, b) =>
        (a.frequency ?? Number.POSITIVE_INFINITY) - (b.frequency ?? Number.POSITIVE_INFINITY),
    )
    .slice(0, limit);
}

/** Aggregate stats used by the browse page and the audio budget report. */
export function getSpineStats() {
  const { manifest, units } = load();
  return {
    ...manifest.counts,
    bands: Array.from({ length: 7 }, (_, i) => {
      const band = (i + 1) as HskBand;
      return {
        band,
        label: band === 7 ? "HSK 7-9" : `HSK ${band}`,
        ...manifest.byBand[String(band)],
        targetMinutes: manifest.byBand[String(band)].units > 0 ? units.find((u) => u.band === band)?.targetMinutes ?? 0 : 0,
      };
    }),
  };
}

export { getGeneratedDir };
function getGeneratedDir() {
  return GENERATED;
}
