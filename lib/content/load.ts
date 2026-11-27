import fs from "node:fs";
import path from "node:path";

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
import { buildLessonScript, scriptAudioKeys, scriptCharacterCount } from "@/lib/audio/build-lesson";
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

function readJson<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(GENERATED, name), "utf8")) as T;
}

function load() {
  if (cache) return cache;

  const words = readJson<Word[]>("words.json");
  const characters = readJson<CharacterEntry[]>("characters.json");
  const grammar = readJson<GrammarPoint[]>("grammar.json");
  const tasks = readJson<Task[]>("tasks.json");
  const topics = readJson<Topic[]>("topics.json");
  const units = readJson<Unit[]>("units.json");
  const manifest = readJson<SpineManifest>("manifest.json");

  const wordsById = new Map(words.map((w) => [w.id, w]));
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

/**
 * Review material for a unit: the most recent earlier units of the same band,
 * newest first. Cross-day review is what the lesson script leans on so a short
 * unit still has something to retrieve.
 */
export function getReviewWords(unit: Unit, limit = 6): Word[] {
  const { unitsByBand } = load();
  const siblings = (unitsByBand.get(unit.band) ?? []).filter((u) => u.index < unit.index);
  const out: Word[] = [];
  for (let i = siblings.length - 1; i >= 0 && out.length < limit; i -= 1) {
    const words = getWordsForUnit(siblings[i].id).slice().reverse();
    for (const word of words) {
      if (out.length >= limit) break;
      out.push(word);
    }
  }
  return out;
}

export function getReviewGrammar(unit: Unit, limit = 1): GrammarPoint[] {
  const { grammar, grammarById } = load();
  const unitGrammar = new Set(unit.grammarIds);
  const earlier = grammar.filter((g) => g.band <= unit.band && !unitGrammar.has(g.id));
  if (earlier.length === 0) return [];
  // Deterministic pick: nearest previous order within the band, else last of prior band.
  const sameBand = earlier.filter((g) => g.band === unit.band);
  const pool = sameBand.length > 0 ? sameBand : earlier;
  return pool.slice(-limit);
}

export interface BuiltLesson {
  script: LessonScript;
  audioKeys: string[];
  characterCount: number;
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
    dialogue: getDialogue(unitId),
  });
  return {
    script,
    audioKeys: scriptAudioKeys(script),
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
  sampleWords: Array<{ hanzi: string; pinyin: string; gloss: string }>;
}

export function getUnitSummaries(band?: HskBand): UnitSummary[] {
  return getUnits(band).map((unit) => {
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

export function getCharacter(hanzi: string): CharacterEntry | null {
  return load().characters.find((c) => c.hanzi === hanzi) ?? null;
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
