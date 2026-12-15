/**
 * Tone minimal-pair drill data.
 *
 * The corpus gives us characters and words, not a ready-made set of tone
 * contrasts. This module derives them:
 *
 *   1. Keep one- and two-syllable items whose tones are all 1-4. (Neutral tone
 *      is a duration/reduction contrast, not a pitch contrast, and the drill
 *      asks the learner to pick a full tone pattern.)
 *   2. Strip the tone from the pinyin (`plainPinyin`) and group by that key.
 *   3. Keep one representative per tone in each group. A group with fewer than
 *      two tones cannot form a trial and is dropped.
 *
 * Two-syllable items train tone *sequences*, which is where learners actually
 * fail: 3-3 sandhi is applied first so the label matches what a speaker says
 * (可以 is labelled 2-3, not 3-3), and items are bucketed by syllable count as
 * well as plain pinyin so 西安 (xi'an) never competes with 先 (xian).
 *
 * The result is data, not a lesson: `pickTrials` chooses what to ask, and the
 * seeded PRNG makes a request reproducible. There is no `Math.random`, no
 * React, and no network here.
 *
 * The corpus read is a *lazy server-only helper*: `process.getBuiltinModule`
 * is resolved at call time, so importing `scoreAnswer` or `describeConfusion`
 * from a client component never pulls `node:fs` into the browser bundle.
 * Pass your own items to `buildMinimalPairIndex` if you need a pure builder.
 */

import type { CharacterEntry, Word } from "../../content/schema";
import {
  plainPinyin,
  splitSyllables,
  toneSequence,
} from "../content/pinyin";

export type DrillTone = 0 | 1 | 2 | 3 | 4;

export type ToneSequence = DrillTone[];

export interface TonePairItem {
  hanzi: string;
  /** Tone-marked pinyin, e.g. "mǎ" or "lǎo shī". */
  pinyin: string;
  /** Tone-stripped pinyin, e.g. "ma" or "laoshi". */
  plain: string;
  /**
   * Bucket id: `plain` for one syllable, `plain|2` for two. The separator keeps
   * one-syllable and two-syllable homographs apart.
   */
  key: string;
  /**
   * The tone pattern the learner has to identify, one entry per syllable.
   * Surface tones: third-tone sandhi is already applied.
   */
  tones: ToneSequence;
  /** Lowest HSK band where the item is introduced. */
  band: number;
  /** First English gloss, or an empty string when the corpus has none. */
  gloss: string;
}

export interface TonePairPrompt {
  hanzi: string;
  pinyin: string;
  tones: ToneSequence;
  gloss: string;
}

export interface TonePairTrial {
  id: string;
  prompt: TonePairPrompt;
  /** Two to four options. Exactly one is the prompt. */
  options: TonePairItem[];
  correctIndex: number;
  contrast: "same-syllable";
}

export interface PickTrialsOptions {
  index: Map<string, TonePairItem[]>;
  count: number;
  /** Bands to include. Omit or pass an empty array for every band. */
  bands?: ReadonlyArray<number>;
  /** Integer seed. The same seed always produces the same trials. */
  seed: number;
  /** Restrict to one- or two-syllable items. Omit for both. */
  syllables?: 1 | 2;
  /**
   * Prefer prompts whose tone pattern contains one of these tones. Used by the
   * planner's weakness-repair block; it narrows the pool, it does not invent.
   */
  focus?: ReadonlyArray<number>;
  /**
   * Only build four-option trials that contain all of tones 1, 2, 3 and 4.
   * Buckets that cannot supply all four are skipped.
   */
  requireAllFourTones?: boolean;
}

export interface AnswerScore {
  correct: boolean;
  /** The option that was expected. Null only when the trial is malformed. */
  expected: TonePairItem | null;
  /** The option at `chosenIndex`, or null when the index is out of range. */
  chosen: TonePairItem | null;
}

export interface MinimalPairStats {
  bucketCount: number;
  itemCount: number;
  /** Per band: how many playable buckets and source items it contains. */
  byBand: Record<string, { buckets: number; items: number }>;
  /** Per syllable count: how many playable buckets and source items. */
  bySyllables: Record<string, { buckets: number; items: number }>;
}

const ALL_BANDS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7];

export const TONE_NAMES: Record<DrillTone, string> = {
  0: "neutral",
  1: "first",
  2: "second",
  3: "third",
  4: "fourth",
};

/** "first tone", "second tone", ... */
export function toneName(tone: number): string {
  const known = TONE_NAMES[tone as DrillTone];
  return known ? `${known} tone` : "unknown tone";
}

/**
 * Deterministic 32-bit PRNG (mulberry32).
 *
 * Exported so tests and future drills can share the exact same stream. The
 * seed is coerced to an unsigned 32-bit integer; non-finite seeds become 0.
 */
export function mulberry32(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = values[i];
    values[i] = values[j];
    values[j] = tmp;
  }
  return values;
}

function cleanGloss(gloss: string | null | undefined): string {
  return (gloss ?? "").trim();
}

/** Third-tone sandhi: 3+3 is spoken 2+3. Only the first syllable changes. */
function applySandhi(tones: ToneSequence): ToneSequence {
  const out = [...tones];
  if (out.length >= 2 && out[0] === 3 && out[1] === 3) out[0] = 2;
  return out;
}

/** Bucket id. One syllable keeps the bare pinyin; longer words are tagged. */
function bucketKey(plain: string, syllables: number): string {
  return syllables <= 1 ? plain : `${plain}|${syllables}`;
}

function compareTones(a: ReadonlyArray<number>, b: ReadonlyArray<number>): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

/**
 * Normalise one corpus/raw item. Returns null for anything that cannot be a
 * minimal-pair member (more than two syllables, neutral tone, bad pinyin).
 */
function makeItem(
  hanzi: string,
  pinyin: string,
  band: number,
  gloss?: string | null,
): TonePairItem | null {
  const cleanHanzi = hanzi.trim();
  const cleanPinyin = pinyin.trim();
  if (!cleanHanzi || !cleanPinyin) return null;

  const syllables = splitSyllables(cleanPinyin);
  if (syllables.length < 1 || syllables.length > 2) return null;

  const lexical = toneSequence(cleanPinyin);
  if (lexical.length !== syllables.length) return null;
  if (lexical.some((tone) => tone < 1 || tone > 4)) return null;

  const tones = applySandhi(lexical as ToneSequence);

  const plain = plainPinyin(cleanPinyin);
  if (!plain || !/^[a-z]+$/.test(plain)) return null;

  return {
    hanzi: cleanHanzi,
    pinyin: cleanPinyin,
    plain,
    key: bucketKey(plain, syllables.length),
    tones,
    band: Number.isFinite(band) ? Math.trunc(band) : 1,
    gloss: cleanGloss(gloss),
  };
}

function normaliseItems(
  items: ReadonlyArray<TonePairItem>,
): TonePairItem[] {
  const out: TonePairItem[] = [];
  for (const item of items) {
    const normalised = makeItem(
      item.hanzi,
      item.pinyin,
      item.band,
      item.gloss,
    );
    if (normalised) out.push(normalised);
  }
  return out;
}

/**
 * When two source items share a plain pinyin + tone, keep the one a learner
 * is most likely to meet first: lower band, then a real gloss, then a stable
 * hanzi order. This is a representative choice, not a popularity contest.
 */
function isBetterRepresentative(
  candidate: TonePairItem,
  current: TonePairItem,
): boolean {
  if (candidate.band !== current.band) return candidate.band < current.band;
  if (Boolean(candidate.gloss) !== Boolean(current.gloss)) {
    return Boolean(candidate.gloss);
  }
  return candidate.hanzi.localeCompare(current.hanzi, "zh") < 0;
}

function buildIndexFromItems(
  items: ReadonlyArray<TonePairItem>,
): Map<string, TonePairItem[]> {
  const byToneSignature = new Map<string, TonePairItem>();

  for (const item of normaliseItems(items)) {
    const signature = `${item.key}~${item.tones.join("-")}`;
    const current = byToneSignature.get(signature);
    if (!current || isBetterRepresentative(item, current)) {
      byToneSignature.set(signature, item);
    }
  }

  const index = new Map<string, TonePairItem[]>();
  for (const item of byToneSignature.values()) {
    const bucket = index.get(item.key);
    if (bucket) bucket.push(item);
    else index.set(item.key, [item]);
  }

  for (const [key, bucket] of index) {
    bucket.sort(
      (a, b) =>
        compareTones(a.tones, b.tones) ||
        a.band - b.band ||
        a.hanzi.localeCompare(b.hanzi, "zh"),
    );

    // Two different characters with the same hanzi would make duplicate
    // options. This cannot happen in the real corpus, but synthetic callers
    // and future packs can be messy. Keep one representative per hanzi.
    const seenHanzi = new Set<string>();
    const deduped = bucket.filter((item) => {
      if (seenHanzi.has(item.hanzi)) return false;
      seenHanzi.add(item.hanzi);
      return true;
    });

    if (deduped.length < 2) {
      index.delete(key);
      continue;
    }
    index.set(key, deduped);
  }

  return index;
}

type NodeFs = typeof import("node:fs");
type NodePath = typeof import("node:path");

function readGeneratedJson<T>(name: string): T[] {
  // Resolved lazily so a client bundle that only imports scoreAnswer /
  // describeConfusion does not contain node:fs.
  if (typeof process === "undefined") return [];

  const getBuiltinModule = (
    process as typeof process & {
      getBuiltinModule?: (id: string) => unknown;
    }
  ).getBuiltinModule;
  if (typeof getBuiltinModule !== "function") return [];

  try {
    const fs = getBuiltinModule.call(process, "node:fs") as NodeFs;
    const path = getBuiltinModule.call(process, "node:path") as NodePath;
    const file = path.join(process.cwd(), "content", "generated", name);
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function loadCorpusItems(): TonePairItem[] {
  const characters = readGeneratedJson<CharacterEntry>("characters.json");
  const words = readGeneratedJson<Word>("words.json");

  const glossByHanziAndPlain = new Map<string, string>();
  for (const word of words) {
    if (word.hanzi.length !== 1) continue;
    const gloss = cleanGloss(word.meanings[0]);
    if (!gloss) continue;
    const key = `${word.hanzi}|${plainPinyin(word.pinyin)}`;
    if (!glossByHanziAndPlain.has(key)) {
      glossByHanziAndPlain.set(key, gloss);
    }
  }

  const raw: TonePairItem[] = [];

  for (const character of characters) {
    const item = makeItem(
      character.hanzi,
      character.pinyin,
      character.band,
      glossByHanziAndPlain.get(
        `${character.hanzi}|${plainPinyin(character.pinyin)}`,
      ),
    );
    if (item) raw.push(item);
  }

  // Words supply a gloss and a word-level band for characters the character
  // pack introduces without one, plus every two-syllable item: tone sequences
  // are where sandhi and sequence memory actually live.
  for (const word of words) {
    if (word.hanzi.length < 1 || word.hanzi.length > 2) continue;
    const item = makeItem(
      word.hanzi,
      word.pinyin,
      word.band,
      word.meanings[0],
    );
    if (item) raw.push(item);
  }

  return raw;
}

let corpusIndexCache: Map<string, TonePairItem[]> | null = null;

/**
 * Build the minimal-pair index keyed by tone-stripped pinyin.
 *
 * With no argument it reads `content/generated/characters.json` and
 * `words.json` once per server process. Pass an explicit array for tests or
 * for a different corpus. Buckets with fewer than two distinct tones are
 * removed: they cannot form a trial.
 */
export function buildMinimalPairIndex(): Map<string, TonePairItem[]>;
export function buildMinimalPairIndex(
  items: ReadonlyArray<TonePairItem>,
): Map<string, TonePairItem[]>;
export function buildMinimalPairIndex(
  items?: ReadonlyArray<TonePairItem>,
): Map<string, TonePairItem[]> {
  if (items) return buildIndexFromItems(items);

  if (!corpusIndexCache) {
    corpusIndexCache = buildIndexFromItems(loadCorpusItems());
  }
  return corpusIndexCache;
}

interface BucketCandidate {
  items: TonePairItem[];
  prompt: TonePairItem;
}

function bucketHasAllFourTones(items: ReadonlyArray<TonePairItem>): boolean {
  // Only meaningful for single syllables; a two-syllable "all four" check would
  // silently compare first tones and mislabel the drill.
  if (items.some((item) => item.tones.length !== 1)) return false;
  const tones = new Set(items.map((item) => item.tones[0]));
  return tones.has(1) && tones.has(2) && tones.has(3) && tones.has(4);
}

function buildTrials(
  options: PickTrialsOptions,
  forcedOptionCount: 2 | undefined,
): TonePairTrial[] {
  const requested = Number.isFinite(options.count)
    ? Math.floor(options.count)
    : 0;
  if (requested <= 0) return [];

  const allowedBands =
    options.bands && options.bands.length > 0
      ? new Set(options.bands)
      : null;

  const candidates: BucketCandidate[] = [];

  // Sort buckets so a Map built in a different insertion order still yields
  // the same trial pool for a given seed.
  const bucketEntries = [...options.index.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  );

  for (const [, bucket] of bucketEntries) {
    const items = bucket
      .filter((item) => !allowedBands || allowedBands.has(item.band))
      .filter(
        (item) => options.syllables === undefined || item.tones.length === options.syllables,
      )
      .slice();

    if (items.length < 2) continue;
    if (options.requireAllFourTones && !bucketHasAllFourTones(items)) {
      continue;
    }

    const promptPool = options.requireAllFourTones
      ? items.filter((item) => item.tones[0] >= 1 && item.tones[0] <= 4)
      : items;

    const focus =
      options.focus && options.focus.length > 0
        ? new Set(options.focus.filter((tone) => tone >= 1 && tone <= 4))
        : null;

    for (const prompt of promptPool) {
      if (focus && !prompt.tones.some((tone) => focus.has(tone))) continue;
      candidates.push({ items, prompt });
    }
  }

  const random = mulberry32(options.seed);
  shuffleInPlace(candidates, random);

  const usedPrompts = new Set<string>();
  const trials: TonePairTrial[] = [];

  for (const candidate of candidates) {
    if (trials.length >= requested) break;

    const { items, prompt } = candidate;
    const promptKey = `${prompt.key}~${prompt.tones.join("-")}~${prompt.hanzi}`;
    if (usedPrompts.has(promptKey)) continue;

    const seenHanzi = new Set<string>([prompt.hanzi]);
    const seenTones = new Set<string>([prompt.tones.join("-")]);
    const distractors: TonePairItem[] = [];

    for (const item of items) {
      if (item.hanzi === prompt.hanzi) continue;
      const toneKey = item.tones.join("-");
      if (seenTones.has(toneKey) || seenHanzi.has(item.hanzi)) continue;
      seenTones.add(toneKey);
      seenHanzi.add(item.hanzi);
      distractors.push(item);
    }

    const targetCount = forcedOptionCount ?? Math.min(4, items.length);
    const wanted = Math.max(1, Math.min(targetCount, distractors.length + 1));
    if (wanted < 2) continue;

    shuffleInPlace(distractors, random);
    const chosenOptions = [prompt, ...distractors.slice(0, wanted - 1)];
    shuffleInPlace(chosenOptions, random);

    const correctIndex = chosenOptions.findIndex(
      (item) => item.hanzi === prompt.hanzi && item.tones.join("-") === prompt.tones.join("-"),
    );
    if (correctIndex < 0) continue;

    usedPrompts.add(promptKey);
    trials.push({
      id: `mp-${(Number.isFinite(options.seed) ? Math.trunc(options.seed) : 0) >>> 0}-${trials.length}-${prompt.plain}-${prompt.tones.join("")}`,
      prompt: {
        hanzi: prompt.hanzi,
        pinyin: prompt.pinyin,
        tones: [...prompt.tones],
        gloss: prompt.gloss,
      },
      options: chosenOptions,
      correctIndex,
      contrast: "same-syllable",
    });
  }

  return trials;
}

/**
 * Choose deterministic, seeded trials.
 *
 * Every option shares the prompt's plain pinyin, and exactly one option is
 * the prompt. If the filtered pool is smaller than `count`, fewer trials are
 * returned; duplicates are never used as padding.
 */
export function pickTrials(options: PickTrialsOptions): TonePairTrial[] {
  return buildTrials(options, undefined);
}

/**
 * Two-option version for a tighter contrast, e.g. 2 vs 3. Both options share
 * the plain pinyin and differ only in tone.
 */
export function pickContrastPairs(
  count: number,
  seed: number,
): TonePairTrial[] {
  return buildTrials(
    {
      index: buildMinimalPairIndex(),
      count,
      bands: ALL_BANDS,
      seed,
      syllables: 1,
    },
    2,
  );
}

/** Score a choice. Out-of-range and non-integer indices are rejected calmly. */
export function scoreAnswer(
  trial: TonePairTrial,
  chosenIndex: number,
): AnswerScore {
  const expected = trial.options[trial.correctIndex] ?? null;
  const valid =
    Number.isInteger(chosenIndex) &&
    chosenIndex >= 0 &&
    chosenIndex < trial.options.length;
  const chosen = valid ? trial.options[chosenIndex] : null;

  return {
    correct: Boolean(expected && chosen && chosenIndex === trial.correctIndex),
    expected,
    chosen,
  };
}

/**
 * A short, plain-English note for the confusions learners actually make.
 * Pass the tones involved in either order; the set is what matters.
 */
export function describeConfusion(tones: ReadonlyArray<number>): string {
  const unique = new Set(
    tones.filter(
      (tone): tone is DrillTone =>
        tone === 1 || tone === 2 || tone === 3 || tone === 4,
    ),
  );

  if (unique.has(2) && unique.has(3)) {
    return "Second and third tone are the pair you are most likely to swap; third tone dips low before it rises.";
  }
  if (unique.has(3) && unique.has(4)) {
    return "Third and fourth tone are easy to swap; third tone dips before it rises, while fourth tone falls from high to low.";
  }
  if (unique.has(1) && unique.has(4)) {
    return "First and fourth tone are opposite shapes; first stays high and level, while fourth starts high and falls away.";
  }
  if (unique.has(1) && unique.has(2)) {
    return "First and second tone are both high, but first stays level while second rises through the middle of your range.";
  }
  if (unique.has(1) && unique.has(3)) {
    return "First tone stays high and level; third tone drops into the bottom of your range before it rises.";
  }
  if (unique.has(2) && unique.has(4)) {
    return "Second tone rises from the middle; fourth tone starts high and falls to the bottom.";
  }
  if (unique.size === 1) {
    return "Only one tone is in play here; listen for the pitch level and direction.";
  }
  return "These tones differ mainly in pitch height and direction; listen to the contour, not the spelling.";
}

/** "3–3", "2–4": a compact label for a tone pattern. */
export function formatTonePattern(tones: ReadonlyArray<number>): string {
  return tones.map((tone) => (tone >= 1 && tone <= 4 ? String(tone) : "?")).join("–");
}

/**
 * A precise note for a wrong tone *sequence*: name the first syllable that
 * differed instead of describing both patterns loosely.
 */
export function describeSequenceMiss(
  expected: ReadonlyArray<number>,
  chosen: ReadonlyArray<number>,
): string {
  if (expected.length < 2 || expected.length !== chosen.length) {
    return describeConfusion([...expected, ...chosen]);
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (expected[i] === chosen[i]) continue;
    const position = i === 0 ? "first" : i === 1 ? "second" : `syllable ${i + 1}`;
    const restMatches = expected
      .slice(i + 1)
      .every((tone, offset) => tone === chosen[i + 1 + offset]);
    return `The ${position} syllable was ${toneName(expected[i])}, not ${toneName(
      chosen[i],
    )}${restMatches ? "; the rest of the pattern matched." : "."}`;
  }
  return "The tones matched; the characters differ.";
}

/** Counts used by the API. Buckets are already the playable, de-duplicated set. */
export function getMinimalPairStats(
  index: Map<string, TonePairItem[]>,
): MinimalPairStats {
  const buckets = [...index.values()];
  let itemCount = 0;
  for (const bucket of buckets) itemCount += bucket.length;

  const byBand: Record<string, { buckets: number; items: number }> = {};
  for (const band of ALL_BANDS) {
    let playable = 0;
    let items = 0;
    for (const bucket of buckets) {
      const inBand = bucket.filter((item) => item.band === band);
      items += inBand.length;
      if (new Set(inBand.map((item) => item.tones.join("-"))).size >= 2) {
        playable += 1;
      }
    }
    byBand[String(band)] = { buckets: playable, items };
  }

  const bySyllables: Record<string, { buckets: number; items: number }> = {};
  for (const syllables of [1, 2]) {
    let playable = 0;
    let items = 0;
    for (const bucket of buckets) {
      if (bucket.some((item) => item.tones.length !== syllables)) continue;
      items += bucket.length;
      playable += 1;
    }
    bySyllables[String(syllables)] = { buckets: playable, items };
  }

  return {
    bucketCount: buckets.length,
    itemCount,
    byBand,
    bySyllables,
  };
}
