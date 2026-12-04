/**
 * Unit-scoped practice.
 *
 * The band-wide grammar drill quotes official examples verbatim, and the
 * syllabus files those examples under a grammar point rather than a vocabulary
 * level: a unit-1 point ships 我哥哥是大学生。 (哥哥 is unit 5). Shadowing that
 * on day one is noise. This module answers a narrower question: what can a
 * learner who has met every word up to and including *this* unit actually
 * read?
 *
 * Sources, in preference order:
 *
 *   1. The unit's own authored dialogue. It is written under a strict
 *      vocabulary constraint, so most lines are readable already.
 *   2. The unit's own grammar points' official examples, when the words are
 *      readable by now.
 *   3. A line from the most recent earlier units, used only as review and only
 *      when the first two cannot supply three items.
 *
 * The rule is character coverage, matching `usesOnlyMetVocabulary`: if the
 * learner has met a character in any word up to this unit, the line is
 * readable. Word tiles are stricter — every tile must be a word the learner
 * has met, or a single character they have met — so an ordering item never
 * hands over a compound from a later unit.
 *
 * Nothing is invented. Sentences are sliced from authored material; the only
 * thing generated is the blank, the tiles and the distractors. Distractors are
 * met words of the same length. When a sentence cannot support an item, it is
 * dropped: a unit with three honest items beats one with eight leaky ones.
 *
 * Deterministic and build-time: `scripts/build-practice.ts` writes
 * `content/practice/units.json`; this module reads it. There is no randomness
 * at request time and no clock in the output.
 */

import fs from "node:fs";
import path from "node:path";

import type { GrammarPoint, HskBand, Unit, Word } from "@/content/schema";
import type { DialogueInput } from "@/lib/content/dialogues";
import { isSpeakableExample } from "@/lib/audio/build-lesson";
import { grammarTitle } from "@/lib/grammar/display";

import {
  makeRng,
  splitFragments,
  type ClozeExercise,
  type Exercise,
  type ExerciseBase,
  type ExerciseKind,
  type OrderExercise,
} from "./grammar";

export const PRACTICE_VERSION = 1;
const PRACTICE_FILE = path.join(process.cwd(), "content", "practice", "units.json");

const HAN = /[\u3400-\u9fff]/;
const BLANK = "＿＿";
const MIN_HAN = 4;
const MAX_HAN = 20;
const MIN_ITEMS = 3;
const MAX_ITEMS = 5;
/**
 * How many of the five slots a unit's own grammar may claim. Two lets a unit
 * that teaches three patterns still practise two of them, without a five-item
 * set becoming a grammar worksheet with no dialogue in it.
 */
const MAX_GRAMMAR_ITEMS = 2;
const MAX_WORD_TILES = 8;
const MIN_WORD_TILES = 3;
const MIN_MULTI_CHAR_TILES = 2;
const MAX_CLAUSE_FRAGMENTS = 6;
const MAX_DICTIONARY_WORD = 8;

const NUMERAL_CHARS = new Set("一二三四五六七八九十百千万亿几两零".split(""));
const CONTENT_POS = /[名动形]/;
const FUNCTION_POS = /[代助副介连量语气]/;

export type PracticeSourceKind = "dialogue" | "grammar";

export interface PracticeSource {
  kind: PracticeSourceKind;
  zh: string;
  en: string;
  /** The unit whose authored dialogue produced a dialogue line. */
  originUnitId: string;
  /** Turn index in that dialogue, or example index in the grammar point. */
  index: number;
  /** Present for grammar sources. */
  point?: GrammarPoint;
}

export interface PracticeInput {
  unit: Unit;
  /** Everything taught before this unit. */
  earlierWords: Word[];
  /** The unit's own words. */
  unitWords: Word[];
  grammar: GrammarPoint[];
  dialogue: DialogueInput | null;
  /**
   * Earlier units' dialogues, newest first. Used only to reach three items when
   * the unit's own material cannot, and labelled as review when it is used.
   */
  earlierDialogues: Array<{ unit: Unit; dialogue: DialogueInput }>;
}

export interface UnitPractice {
  unitId: string;
  band: HskBand;
  index: number;
  /** Words taught up to and including this unit, after de-duplication. */
  metWords: number;
  /** Items from this unit's own dialogue or grammar examples. */
  ownItems: number;
  /** Items borrowed from an earlier unit as review. */
  reviewItems: number;
  exercises: Exercise[];
}

export interface PracticePack {
  version: number;
  units: UnitPractice[];
}

// ---------------------------------------------------------------------------
// Vocabulary scope
// ---------------------------------------------------------------------------

function hanChars(text: string): string[] {
  return Array.from(text).filter((char) => HAN.test(char));
}

function hanCount(text: string): number {
  return hanChars(text).length;
}

/** A rough numeral check, so 一二三四五。 is not mistaken for a sentence. */
function hasNonNumeralHan(text: string): boolean {
  return hanChars(text).some((char) => !NUMERAL_CHARS.has(char));
}

function metCharacters(words: readonly Word[]): Set<string> {
  const met = new Set<string>();
  for (const word of words) {
    for (const char of hanChars(word.hanzi)) met.add(char);
  }
  return met;
}

/** Character coverage, the same test the lesson builder uses. */
export function isReadableByNow(zh: string, met: ReadonlySet<string>): boolean {
  for (const char of hanChars(zh)) {
    if (!met.has(char)) return false;
  }
  return true;
}

function dedupeWords(words: readonly Word[]): Word[] {
  const seen = new Set<string>();
  const out: Word[] = [];
  for (const word of words) {
    if (seen.has(word.hanzi)) continue;
    seen.add(word.hanzi);
    out.push(word);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Source collection
// ---------------------------------------------------------------------------

function eligibleSource(zh: string | null | undefined, en: string | null | undefined): boolean {
  const text = (zh ?? "").trim();
  if (!text) return false;
  if (!en || en.trim().length === 0) return false;
  const count = hanCount(text);
  if (count < MIN_HAN || count > MAX_HAN) return false;
  if (!hasNonNumeralHan(text)) return false;
  // A reference table is not a line anyone says. Reusing the lesson builder's
  // rule keeps one definition of "speakable" for the two surfaces.
  return isSpeakableExample(text);
}

function dialogueSources(
  dialogue: DialogueInput | null,
  originUnitId: string,
  met: ReadonlySet<string>,
): PracticeSource[] {
  const out: PracticeSource[] = [];
  if (!dialogue) return out;
  for (const [index, turn] of dialogue.turns.entries()) {
    const zh = (turn.hanzi ?? "").trim();
    if (!eligibleSource(zh, turn.en)) continue;
    if (!isReadableByNow(zh, met)) continue;
    out.push({ kind: "dialogue", zh, en: turn.en.trim(), originUnitId, index });
  }
  return out;
}

function grammarSources(
  grammar: readonly GrammarPoint[],
  originUnitId: string,
  met: ReadonlySet<string>,
): PracticeSource[] {
  const out: PracticeSource[] = [];
  for (const point of grammar) {
    for (const [index, example] of point.examples.entries()) {
      const zh = (example.zh ?? "").trim();
      if (!eligibleSource(zh, example.en)) continue;
      if (!isReadableByNow(zh, met)) continue;
      out.push({
        kind: "grammar",
        zh,
        en: (example.en ?? "").trim(),
        originUnitId,
        index,
        point,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

function maxWordLength(words: readonly Word[]): number {
  return Math.min(
    MAX_DICTIONARY_WORD,
    words.reduce((longest, word) => Math.max(longest, Array.from(word.hanzi).length), 1),
  );
}

function tileRun(run: string, dictionary: ReadonlySet<string>, max: number): string[] {
  const chars = Array.from(run);
  const out: string[] = [];
  let i = 0;
  while (i < chars.length) {
    let take = 1;
    const ceiling = Math.min(max, chars.length - i);
    for (let length = ceiling; length > 1; length -= 1) {
      const candidate = chars.slice(i, i + length).join("");
      if (dictionary.has(candidate)) {
        take = length;
        break;
      }
    }
    out.push(chars.slice(i, i + take).join(""));
    i += take;
  }
  return out;
}

/**
 * Greedy longest-match word tiling. Punctuation stays attached to the tile it
 * follows, so the tiles concatenate back to the sentence exactly.
 */
function tileSentence(zh: string, words: readonly Word[]): string[] | null {
  const dictionary = new Set(words.map((word) => word.hanzi));
  const max = maxWordLength(words);
  const out: string[] = [];
  let run = "";

  for (const char of Array.from(zh)) {
    if (/[\p{P}\p{S}]/u.test(char)) {
      if (run) {
        const pieces = tileRun(run, dictionary, max);
        pieces[pieces.length - 1] += char;
        out.push(...pieces);
        run = "";
      } else {
        // Leading punctuation has no correct place once the tiles shuffle.
        if (out.length === 0) return null;
        out[out.length - 1] += char;
      }
      continue;
    }
    run += char;
  }
  if (run) out.push(...tileRun(run, dictionary, max));
  return out;
}

function knownTile(tile: string, words: readonly Word[], met: ReadonlySet<string>): boolean {
  const bare = tile.replace(/[\s\p{P}\p{S}]/gu, "");
  if (!bare) return false;
  if (words.some((word) => word.hanzi === bare)) return true;
  return Array.from(bare).length === 1 && met.has(bare);
}

function wordOrderPlan(
  zh: string,
  words: readonly Word[],
  met: ReadonlySet<string>,
): string[] | null {
  if (/[、]/.test(zh)) return null;
  const tiles = tileSentence(zh, words);
  if (!tiles) return null;
  if (tiles.length < MIN_WORD_TILES || tiles.length > MAX_WORD_TILES) return null;
  if (!tiles.every((tile) => hanCount(tile) > 0)) return null;
  if (new Set(tiles).size < 2) return null;
  if (!tiles.every((tile) => knownTile(tile, words, met))) return null;
  const multi = tiles.filter(
    (tile) => Array.from(tile.replace(/[\s\p{P}\p{S}]/gu, "")).length >= 2,
  ).length;
  if (multi < MIN_MULTI_CHAR_TILES) return null;
  return tiles;
}

function clauseOrderPlan(zh: string): string[] | null {
  const fragments = splitFragments(zh);
  if (fragments.length < 3 || fragments.length > MAX_CLAUSE_FRAGMENTS) return null;
  if (!fragments.every((fragment) => hanCount(fragment) > 0)) return null;
  if (new Set(fragments).size < 2) return null;
  return fragments;
}

interface OrderPlan {
  solution: string[];
  granularity: "clause" | "word";
}

function orderPlanFor(
  zh: string,
  words: readonly Word[],
  met: ReadonlySet<string>,
): OrderPlan | null {
  const clauses = clauseOrderPlan(zh);
  if (clauses) return { solution: clauses, granularity: "clause" };
  const wordPlan = wordOrderPlan(zh, words, met);
  if (wordPlan) return { solution: wordPlan, granularity: "word" };
  return null;
}

// ---------------------------------------------------------------------------
// Cloze
// ---------------------------------------------------------------------------

interface TileSpan {
  text: string;
  start: number;
  end: number;
}

function wordSpans(zh: string, words: readonly Word[]): TileSpan[] {
  const dictionary = new Set(words.map((word) => word.hanzi));
  const max = maxWordLength(words);
  const chars = Array.from(zh);
  const spans: TileSpan[] = [];
  let i = 0;
  while (i < chars.length) {
    if (!HAN.test(chars[i])) {
      i += 1;
      continue;
    }
    let take = 1;
    let hit: string | null = null;
    const ceiling = Math.min(max, chars.length - i);
    for (let length = ceiling; length > 1; length -= 1) {
      const candidate = chars.slice(i, i + length).join("");
      if (dictionary.has(candidate)) {
        hit = candidate;
        take = length;
        break;
      }
    }
    if (hit) {
      spans.push({ text: hit, start: i, end: i + take });
      i += take;
    } else {
      i += 1;
    }
  }
  return spans;
}

function posOf(word: Word | undefined): string {
  return (word?.pos ?? []).join("");
}

function countOccurrences(zh: string, part: string): number {
  return zh.split(part).length - 1;
}

interface ClozePlan {
  text: string;
  answer: string;
  options: string[];
}

/**
 * Blank one met word, and offer three other met words of the same length.
 *
 * Content words are preferred: a one-character particle is a lottery, and a
 * pronoun blank is usually answered from the English prompt without reading
 * the sentence. The English gloss is the prompt, which is also what keeps a
 * cloze honest when two words would both fit the frame.
 */
function clozePlanFor(zh: string, words: readonly Word[], rng: () => number): ClozePlan | null {
  const dictionary = new Map(words.map((word) => [word.hanzi, word]));
  const candidates = wordSpans(zh, words)
    .filter((span) => span.text.length >= 2 && span.text.length <= 3)
    .filter((span) => countOccurrences(zh, span.text) === 1)
    .map((span) => {
      const pos = posOf(dictionary.get(span.text));
      let score = 0;
      if (CONTENT_POS.test(pos)) score += 6;
      if (FUNCTION_POS.test(pos)) score -= 6;
      if (span.text.length === 2) score += 1;
      return { ...span, pos, score };
    })
    .sort((a, b) => b.score - a.score || a.start - b.start);

  for (const candidate of candidates) {
    const sameLength = words.filter(
      (word) =>
        word.hanzi.length === candidate.text.length &&
        word.hanzi !== candidate.text &&
        !zh.includes(word.hanzi),
    );
    if (sameLength.length < 3) continue;

    const ranked = [...sameLength].sort((a, b) => {
      const shared = (word: Word) => {
        let score = 0;
        const pos = posOf(word);
        if (pos === candidate.pos) score += 4;
        else if (CONTENT_POS.test(pos) === CONTENT_POS.test(candidate.pos)) score += 1;
        if (word.hanzi.slice(-1) === candidate.text.slice(-1)) score += 2;
        if (word.hanzi.slice(0, 1) === candidate.text.slice(0, 1)) score += 1;
        return score;
      };
      return shared(b) - shared(a) || (a.hanzi < b.hanzi ? -1 : 1);
    });

    const options = [candidate.text];
    for (const word of ranked) {
      if (options.includes(word.hanzi)) continue;
      options.push(word.hanzi);
      if (options.length === 4) break;
    }
    if (options.length < 4) continue;

    const chars = Array.from(zh);
    const text = `${chars.slice(0, candidate.start).join("")}${BLANK}${chars
      .slice(candidate.end)
      .join("")}`;

    return { text, answer: candidate.text, options: shuffled(options, rng) };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Deterministic shuffling
// ---------------------------------------------------------------------------

function seeded(seedText: string, salt: number): () => number {
  let hash = 2166136261;
  for (const char of seedText) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return makeRng(((hash >>> 0) + salt * 2654435761) >>> 0);
}

function shuffled<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  // Never hand back the solution unchanged: that is a free point, not a task.
  if (out.length > 1 && out.every((item, index) => item === items[index])) {
    const first = out.shift();
    if (first !== undefined) out.push(first);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Exercise construction
// ---------------------------------------------------------------------------

interface Plans {
  order: OrderPlan | null;
  cloze: ClozePlan | null;
}

function sourceKey(source: PracticeSource): string {
  return `${source.kind}:${source.originUnitId}:${source.index}:${source.point?.id ?? ""}`;
}

function idsFor(source: PracticeSource, unit: Unit): { grammarId: string; exampleId: string } {
  if (source.kind === "dialogue") {
    return {
      grammarId: source.originUnitId === unit.id ? `d:${unit.id}` : `r:${source.originUnitId}`,
      exampleId:
        source.originUnitId === unit.id
          ? `${unit.id}:t${source.index}`
          : `${source.originUnitId}:t${source.index}`,
    };
  }
  const pointId = source.point?.id ?? "g000";
  return { grammarId: pointId, exampleId: `${pointId}:e${source.index}` };
}

function originLabel(source: PracticeSource, unit: Unit, earlier: readonly Unit[]): string {
  if (source.kind !== "dialogue" || source.originUnitId === unit.id) {
    return source.kind === "dialogue" ? `Unit ${unit.index} dialogue` : "Grammar";
  }
  const origin = earlier.find((candidate) => candidate.id === source.originUnitId);
  return origin ? `Review: Unit ${origin.index}` : "Review from an earlier unit";
}

function baseExercise(
  unit: Unit,
  source: PracticeSource,
  kind: ExerciseKind,
  earlier: readonly Unit[],
): ExerciseBase {
  const point = source.point;
  const ids = idsFor(source, unit);
  return {
    id: `${ids.exampleId}:${kind}`,
    kind,
    grammarId: ids.grammarId,
    grammarTitle:
      source.kind === "dialogue"
        ? originLabel(source, unit, earlier)
        : point
          ? grammarTitle(point.title)
          : "Grammar",
    grammarPattern: point?.pattern ?? null,
    band: unit.band as HskBand,
    exampleIndex: source.index,
    exampleZh: source.zh,
    prompt: source.en,
    explanation: point?.explanation ?? null,
    explanationSource: point?.explanationSource ?? "none",
    trap: point?.trap ?? null,
    openEnded: false,
    unitId: unit.id,
    source: source.kind,
    originUnitId: source.originUnitId,
  };
}

function buildCloze(
  unit: Unit,
  source: PracticeSource,
  plan: ClozePlan,
  earlier: readonly Unit[],
): ClozeExercise {
  return {
    ...baseExercise(unit, source, "cloze", earlier),
    kind: "cloze",
    text: plan.text,
    answer: plan.answer,
    options: plan.options,
    openEnded: false,
  };
}

function buildOrder(
  unit: Unit,
  source: PracticeSource,
  plan: OrderPlan,
  earlier: readonly Unit[],
  ordinal: number,
): OrderExercise {
  const rng = seeded(`${sourceKey(source)}|order`, ordinal);
  return {
    ...baseExercise(unit, source, "order", earlier),
    kind: "order",
    granularity: plan.granularity,
    fragments: shuffled(plan.solution, rng),
    solution: plan.solution,
    answer: source.zh,
    openEnded: false,
  };
}

function dedupeSources(sources: readonly PracticeSource[]): PracticeSource[] {
  const seen = new Set<string>();
  const out: PracticeSource[] = [];
  for (const source of sources) {
    if (seen.has(source.zh)) continue;
    seen.add(source.zh);
    out.push(source);
  }
  return out;
}

/**
 * Build one unit's practice set.
 *
 * Three to five items. The unit's own material always comes first; an earlier
 * unit's dialogue is only borrowed when the unit itself cannot supply three
 * items, and then it is labelled as review. When even that is not enough, the
 * set is shorter rather than leaky.
 */
export function buildUnitPractice(input: PracticeInput): UnitPractice {
  const { unit, grammar, dialogue } = input;
  const metWords = dedupeWords([...input.earlierWords, ...input.unitWords]);
  const met = metCharacters(metWords);
  const earlierUnits = input.earlierDialogues.map((entry) => entry.unit);

  const ownDialogue = dialogueSources(dialogue, unit.id, met);
  const ownGrammar = grammarSources(grammar, unit.id, met);
  const own = dedupeSources([...ownDialogue, ...ownGrammar]);

  const planCache = new Map<string, Plans>();
  const plansFor = (source: PracticeSource): Plans => {
    const key = sourceKey(source);
    const cached = planCache.get(key);
    if (cached) return cached;
    const rng = seeded(`${unit.id}|${key}|cloze`, 1);
    const plans: Plans = {
      order: orderPlanFor(source.zh, metWords, met),
      cloze: clozePlanFor(source.zh, metWords, rng),
    };
    planCache.set(key, plans);
    return plans;
  };

  const usable = (source: PracticeSource) => {
    const plans = plansFor(source);
    return plans.order !== null || plans.cloze !== null;
  };

  const chosen: PracticeSource[] = [];
  const take = (source: PracticeSource): boolean => {
    if (chosen.length >= MAX_ITEMS) return false;
    const key = sourceKey(source);
    if (chosen.some((existing) => sourceKey(existing) === key)) return false;
    if (!usable(source)) return false;
    chosen.push(source);
    return true;
  };

  /**
   * A dialogue is long enough to fill every slot, so the unit's own grammar used
   * to lose the competition outright and appeared in 11 of 175 units. The pattern
   * a lesson just taught is the thing most worth practising, so it is taken
   * first: one example per grammar point, up to the quota, then dialogue.
   */
  const grammarSlots: PracticeSource[] = [];
  const seenPoints = new Set<string>();
  for (const source of ownGrammar) {
    if (!source.point) continue;
    if (seenPoints.has(source.point.id)) continue;
    seenPoints.add(source.point.id);
    grammarSlots.push(source);
    if (grammarSlots.length >= MAX_GRAMMAR_ITEMS) break;
  }
  for (const source of grammarSlots) take(source);
  for (const source of own) {
    if (chosen.length >= MAX_ITEMS) break;
    take(source);
  }

  const review: PracticeSource[] = [];
  let reviewCursor = 0;
  const loadReview = (): void => {
    if (review.length > 0 || reviewCursor > 0) return;
    const seen = new Set<string>();
    for (const entry of input.earlierDialogues) {
      for (const source of dialogueSources(entry.dialogue, entry.unit.id, met)) {
        if (seen.has(source.zh)) continue;
        seen.add(source.zh);
        review.push(source);
        if (review.length >= 40) return;
      }
    }
  };

  if (chosen.length < MIN_ITEMS) {
    loadReview();
    while (chosen.length < MIN_ITEMS && reviewCursor < review.length) {
      const source = review[reviewCursor];
      reviewCursor += 1;
      if (!source) continue;
      if (chosen.some((existing) => existing.zh === source.zh)) continue;
      if (!usable(source)) continue;
      chosen.push(source);
    }
  }

  const exercises: Exercise[] = [];
  const used = new Set<string>();
  const add = (source: PracticeSource, kind: ExerciseKind): boolean => {
    const key = `${sourceKey(source)}|${kind}`;
    if (used.has(key)) return false;
    const plans = plansFor(source);
    const ordinal = exercises.length;
    if (kind === "order" && plans.order) {
      exercises.push(buildOrder(unit, source, plans.order, earlierUnits, ordinal));
      used.add(key);
      return true;
    }
    if (kind === "cloze" && plans.cloze) {
      exercises.push(buildCloze(unit, source, plans.cloze, earlierUnits));
      used.add(key);
      return true;
    }
    return false;
  };

  // One item per sentence first, alternating kinds, so a set is not the same
  // task repeated.
  chosen.forEach((source, index) => {
    const rotation: ExerciseKind[] = index % 2 === 0 ? ["order", "cloze"] : ["cloze", "order"];
    for (const kind of rotation) {
      if (add(source, kind)) break;
    }
  });

  // If a thin unit produced fewer than three items, use the other kind on the
  // sentences it does have before borrowing anything else.
  while (exercises.length < MIN_ITEMS) {
    let progressed = false;
    for (const source of chosen) {
      for (const kind of ["order", "cloze"] as const) {
        if (add(source, kind)) {
          progressed = true;
          break;
        }
      }
      if (exercises.length >= MIN_ITEMS) break;
    }
    if (!progressed) break;
  }

  // Still short: add another readable earlier line, but only one that can
  // carry an item, and never past the minimum.
  while (exercises.length < MIN_ITEMS && reviewCursor < review.length) {
    const source = review[reviewCursor];
    reviewCursor += 1;
    if (!source) continue;
    if (!usable(source)) continue;
    for (const kind of ["order", "cloze"] as const) {
      if (add(source, kind)) break;
    }
  }

  return {
    unitId: unit.id,
    band: unit.band as HskBand,
    index: unit.index,
    metWords: metWords.length,
    ownItems: exercises.filter((exercise) => exercise.originUnitId === unit.id).length,
    reviewItems: exercises.filter((exercise) => exercise.originUnitId !== unit.id).length,
    exercises,
  };
}

// ---------------------------------------------------------------------------
// Loader
// ---------------------------------------------------------------------------

let packCache: PracticePack | null = null;

function isExercise(value: unknown): value is Exercise {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    (record.kind === "cloze" || record.kind === "order" || record.kind === "translate") &&
    typeof record.exampleZh === "string" &&
    typeof record.answer === "string"
  );
}

function parsePack(raw: unknown): PracticePack {
  if (typeof raw !== "object" || raw === null) return { version: PRACTICE_VERSION, units: [] };
  const record = raw as { version?: unknown; units?: unknown };
  if (!Array.isArray(record.units)) return { version: PRACTICE_VERSION, units: [] };
  const units: UnitPractice[] = [];
  for (const entry of record.units) {
    if (typeof entry !== "object" || entry === null) continue;
    const unit = entry as Partial<UnitPractice> & { exercises?: unknown };
    if (typeof unit.unitId !== "string") continue;
    if (typeof unit.band !== "number" || typeof unit.index !== "number") continue;
    const exercises = Array.isArray(unit.exercises) ? unit.exercises.filter(isExercise) : [];
    units.push({
      unitId: unit.unitId,
      band: unit.band as HskBand,
      index: unit.index,
      metWords: typeof unit.metWords === "number" ? unit.metWords : 0,
      ownItems: typeof unit.ownItems === "number" ? unit.ownItems : 0,
      reviewItems: typeof unit.reviewItems === "number" ? unit.reviewItems : 0,
      exercises,
    });
  }
  return { version: typeof record.version === "number" ? record.version : PRACTICE_VERSION, units };
}

export function getPracticePack(): PracticePack {
  if (packCache) return packCache;
  try {
    const raw = JSON.parse(fs.readFileSync(PRACTICE_FILE, "utf8")) as unknown;
    packCache = parsePack(raw);
  } catch {
    // A checkout without the generated practice pack still renders the unit
    // pages; the practice section says it has no items rather than crashing.
    packCache = { version: PRACTICE_VERSION, units: [] };
  }
  return packCache;
}

export function getUnitPractice(unitId: string): UnitPractice | null {
  return getPracticePack().units.find((entry) => entry.unitId === unitId) ?? null;
}

export function unitPracticeCoverage(unitId: string): {
  items: number;
  order: number;
  cloze: number;
  own: number;
  review: number;
} {
  const entry = getUnitPractice(unitId);
  const exercises = entry?.exercises ?? [];
  return {
    items: exercises.length,
    order: exercises.filter((exercise) => exercise.kind === "order").length,
    cloze: exercises.filter((exercise) => exercise.kind === "cloze").length,
    own: entry?.ownItems ?? 0,
    review: entry?.reviewItems ?? 0,
  };
}
