/**
 * Vocabulary size items.
 *
 * The lexicon milestones are counts of words — 500, 1,500, 4,000, 9,000,
 * 20,000 — so the only honest test is an estimate. Nobody can be shown twenty
 * thousand words, and a checklist you mark yourself measures confidence, not
 * vocabulary. What can be done is what vocabulary tests have always done: sample
 * by frequency, ask for the sense, and scale up with the error stated.
 *
 * Four decisions worth writing down, because each is a place this could quietly
 * inflate the number:
 *
 * 1. Sampling is stratified by frequency. A uniform draw from 20,000 ranked
 *    words is 95% rare words and estimates nothing about the words a learner
 *    actually meets; five slices of equal rank width, four items each, does.
 * 2. Distractors come from the same slice. A sense borrowed from far-rarer
 *    words is not a distractor, it is a clue, and it raises the score.
 * 3. Words whose only sense is "see 主" or "erhua variant of 玩意" are dropped.
 *    There is no meaning there to match.
 * 4. Items walk their slice rather than sampling it. Seed 1 and seed 2 test
 *    disjoint blocks, so a second set adds evidence instead of repeating it.
 *
 * Server-side only: it reads the generated frequency order from disk. The
 * estimate that turns answers into words-known lives in `local-log.ts`, which
 * the browser imports.
 */
import fs from "node:fs";
import path from "node:path";

import {
  VOCAB_ITEMS_PER_SLICE,
  VOCAB_LEVELS,
  VOCAB_MIN_ITEMS,
  VOCAB_SLICES,
  isVocabLevel,
  safeVocabLevel,
  vocabPoint,
  vocabSlices,
  vocabSlicesFor,
  type VocabLevel,
} from "@/lib/drills/local-log";
import { competingGloss, shortGloss } from "@/lib/drills/script";
import { mulberry32 } from "@/lib/drills/minimal-pairs";

export { VOCAB_LEVELS, VOCAB_SLICES, isVocabLevel, safeVocabLevel, vocabPoint, vocabSlices };
export type { VocabLevel };

export const VOCAB_ITEMS_PER_SET = VOCAB_SLICES * VOCAB_ITEMS_PER_SLICE;

/**
 * Every level the milestone graph names, whether or not it can be tested.
 *
 * `VOCAB_LEVELS` is the subset the estimator accepts. The difference is the
 * point of this list: `lexicon.20000` exists as a milestone, and the reason it
 * cannot be measured belongs next to the reason the others can, rather than in a
 * paragraph someone will edit out of date.
 */
export const VOCAB_CANDIDATE_LEVELS = [500, 1500, 4000, 9000, 20000] as const;

export interface VocabPrompt {
  /** Unique per item; the word id is the exercise id in the log. */
  id: string;
  wordId: string;
  hanzi: string;
  pinyin: string;
  band: number;
  /** Position in the frequency order, 1 = most frequent. */
  rank: number;
  /** Which of the five slices of the level this came from. */
  slice: number;
  gloss: string;
  glossOptions: string[];
  glossIndex: number;
}

interface VocabCandidate {
  wordId: string;
  hanzi: string;
  pinyin: string;
  band: number;
  rank: number;
  gloss: string;
}

/**
 * A sense that is actually a meaning.
 *
 * CC-CEDICT cross-reference entries ("see 主") and erhua notes ("erhua variant
 * of 玩意") are pointers, not meanings; used as an option they are unanswerable.
 * The feed applies the same rule, so this is a belt-and-braces check on a
 * generated file rather than the only guard.
 */
const NOT_A_MEANING = /^(see |variant of|used in|same as|also written|old variant|erhua)\b/i;

/**
 * The order the test samples, read from `content/generated/vocab-order.json`.
 *
 * It used to be derived from the word spine: the syllabus's own frequency field,
 * sorted. That field stops at 10,068 words, so a 20,000-word test had two fifths
 * with nothing in them. The order is now built from a 50,000-entry subtitle
 * corpus (`scripts/build-vocab-order.ts`), which is twenty-two thousand words
 * deep and records its source, licence and hash beside the ranks.
 *
 * A missing file is a valid state — a checkout before the feed has run — and
 * yields an empty pool rather than an error. `generateVocab` then returns no
 * items and the page says so.
 */
export interface VocabOrderStats {
  rawLines: number;
  cjkTokens: number;
  foldedTraditional: number;
  uniqueWords: number;
  kept: number;
  droppedWithoutGloss: number;
  droppedUnreadable: number;
  /** Folded onto characters outside U+4E00–U+9FFF, which the test does not ask. */
  droppedOutsideRange: number;
  sharedGlosses: number;
}

export interface VocabOrderSource {
  source: string;
  url: string;
  licence: string;
  sha256: string;
  stats: VocabOrderStats;
}

interface OrderFile {
  source?: unknown;
  url?: unknown;
  licence?: unknown;
  sha256?: unknown;
  stats?: unknown;
  entries?: unknown;
}

let orderCache: { pool: VocabCandidate[]; source: VocabOrderSource | null } | null = null;

function readOrder(): { pool: VocabCandidate[]; source: VocabOrderSource | null } {
  if (orderCache) return orderCache;

  let parsed: OrderFile | null = null;
  try {
    parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "vocab-order.json"), "utf8"),
    ) as OrderFile;
  } catch {
    parsed = null;
  }
  if (!parsed || !Array.isArray(parsed.entries)) {
    orderCache = { pool: [], source: null };
    return orderCache;
  }

  const pool: VocabCandidate[] = [];
  const seen = new Set<string>();
  const entries = parsed.entries as Array<Record<string, unknown>>;

  for (const entry of entries) {
    const hanzi = entry.hanzi;
    const gloss = entry.gloss;
    const rank = entry.rank;
    if (typeof hanzi !== "string" || typeof gloss !== "string") continue;
    if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1) continue;
    if (!gloss.trim() || NOT_A_MEANING.test(gloss.trim())) continue;
    // One sense per spelling: asking 之 twice is asking one word twice.
    if (seen.has(hanzi)) continue;
    seen.add(hanzi);
    pool.push({
      wordId: `freq.${hanzi}`,
      hanzi,
      pinyin: typeof entry.pinyin === "string" ? entry.pinyin : "",
      band: typeof entry.band === "number" ? Math.min(7, Math.max(1, entry.band)) : 7,
      rank,
      gloss,
    });
  }

  const stats = parsed.stats as VocabOrderStats | undefined;
  const source: VocabOrderSource | null =
    typeof parsed.source === "string" && stats && typeof stats.kept === "number"
      ? {
          source: parsed.source,
          url: typeof parsed.url === "string" ? parsed.url : "",
          licence: typeof parsed.licence === "string" ? parsed.licence : "",
          sha256: typeof parsed.sha256 === "string" ? parsed.sha256 : "",
          stats,
        }
      : null;

  orderCache = { pool, source };
  return orderCache;
}

export function vocabPool(): VocabCandidate[] {
  return readOrder().pool;
}

/**
 * Where the order came from, and what was dropped making it.
 *
 * The page quotes this rather than a hand-written number: the corpus is a
 * subtitle list, so it over-weights spoken language, and it arrives tokenised
 * from films — 10,008 Chinese tokens in it are phrases no dictionary glosses and
 * are dropped before ranking. A reader who wants to check what was measured can
 * compare these with the provenance file.
 */
export function vocabOrderSource(): VocabOrderSource | null {
  return readOrder().source;
}

/** How many words the order actually places. */
export function vocabCorpusSize(): number {
  return vocabPool().length;
}

function pickGlosses(
  origin: VocabCandidate,
  slice: readonly VocabCandidate[],
  pool: readonly VocabCandidate[],
  random: () => number,
): { options: string[]; index: number } {
  // Same slice first, so every distractor is a word of comparable rarity.
  const local = slice.filter(
    (row) => row.hanzi !== origin.hanzi && !competingGloss(row.gloss, origin.gloss),
  );
  const anywhere = pool.filter(
    (row) => row.hanzi !== origin.hanzi && !competingGloss(row.gloss, origin.gloss),
  );
  const source = local.length >= 12 ? local : anywhere;

  const options: string[] = [origin.gloss];
  let guard = 0;
  while (options.length < 4 && guard < 400 && source.length > 0) {
    guard += 1;
    const candidate = source[Math.floor(random() * source.length)]?.gloss;
    if (!candidate || options.includes(candidate)) continue;
    options.push(candidate);
  }

  for (let index = options.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = options[index]!;
    options[index] = options[swap]!;
    options[swap] = held;
  }
  return { options, index: options.indexOf(origin.gloss) };
}

export interface GenerateVocabOptions {
  level: VocabLevel;
  seed?: number;
  count?: number;
}

/**
 * One set: four words from each frequency slice of the level, interleaved so the
 * set does not open with the four easiest words and end with the four rarest.
 */
export function generateVocab(options: GenerateVocabOptions): VocabPrompt[] {
  const level = safeVocabLevel(options.level);
  const pool = vocabPool();
  const count = Math.min(
    VOCAB_ITEMS_PER_SET,
    Math.max(VOCAB_SLICES, Math.floor(options.count ?? VOCAB_ITEMS_PER_SET)),
  );
  const perSlice = Math.max(1, Math.floor(count / VOCAB_SLICES));
  const seed = Math.max(1, Math.floor(options.seed ?? 1));

  const columns: VocabPrompt[][] = [];

  vocabSlices(level).forEach((range, slice) => {
    const bucket = pool.filter((row) => row.rank >= range.from && row.rank <= range.to);
    if (bucket.length === 0) return;

    const span = Math.min(perSlice, bucket.length);
    const stride = Math.max(1, bucket.length - span + 1);
    const start = ((seed - 1) * perSlice) % stride;
    const picked = bucket.slice(start, start + span);

    const column = picked.map((candidate, index) => {
      const random = mulberry32(seed * 1000 + slice * 100 + index);
      const { options: glossOptions, index: glossIndex } = pickGlosses(
        candidate,
        bucket,
        pool,
        random,
      );
      return {
        id: `vocab:${candidate.wordId}`,
        wordId: candidate.wordId,
        hanzi: candidate.hanzi,
        pinyin: candidate.pinyin,
        band: candidate.band,
        rank: candidate.rank,
        slice,
        gloss: candidate.gloss,
        glossOptions,
        glossIndex,
      } satisfies VocabPrompt;
    });
    columns.push(column);
  });

  // Round-robin across slices: item 1 from the first slice, item 2 from the
  // second, and so on, so a set always spans the whole range.
  const items: VocabPrompt[] = [];
  for (let row = 0; row < perSlice; row += 1) {
    for (const column of columns) {
      const item = column[row];
      if (item) items.push(item);
    }
  }
  return items.slice(0, count);
}

export interface VocabCoverage {
  level: VocabLevel;
  /** Words at or below this rank that can be asked. */
  pool: number;
  maxItems: number;
  slices: Array<{ from: number; to: number; words: number }>;
}

/**
 * Can a level be tested at all?
 *
 * A judged estimate needs two disjoint sets of forty items, which is eight
 * askable words in every one of the five slices. Below that, a slice contributes
 * either nothing — and the slice's contribution is a fifth of the estimate — or
 * the same four words twice, which is not evidence.
 *
 * This is the check that made `lexicon.20000` visibly unimplementable while the
 * order was the syllabus list and stopped at 10,068 words: two slices of that
 * test had nothing in them. It is executable rather than a comment so that a
 * longer list turns the level on by itself — and so that a shorter one turns it
 * off instead of asking four words and a fifth of nothing.
 */
export interface VocabSliceCoverage {
  from: number;
  to: number;
  /** Rank positions in the window, tested or not. */
  width: number;
  /** Words the corpus can actually ask from it. */
  words: number;
}

export interface VocabFeasibility {
  level: number;
  slices: VocabSliceCoverage[];
  /** Where the frequency order stops: the last rank the corpus can place. */
  orderEndsAt: number;
  /** The emptiest slice. Feasibility is decided by this, not by the total. */
  minPerSlice: number;
  /** Words needed per slice: two sets of four. */
  requiredPerSlice: number;
  feasible: boolean;
  /** Askable words the level is short by, summed over the slices that are short. */
  shortfall: number;
}

export function vocabFeasibility(level: number): VocabFeasibility {
  const pool = vocabPool();
  const requiredPerSlice = Math.ceil(VOCAB_MIN_ITEMS / VOCAB_SLICES);
  const slices = vocabSlicesFor(level).map((range) => ({
    ...range,
    width: range.to - range.from + 1,
    words: pool.filter((row) => row.rank >= range.from && row.rank <= range.to).length,
  }));
  const minPerSlice = slices.reduce(
    (lowest, slice) => Math.min(lowest, slice.words),
    Number.POSITIVE_INFINITY,
  );
  const shortfall = slices.reduce(
    (sum, slice) => sum + Math.max(0, requiredPerSlice - slice.words),
    0,
  );
  return {
    level,
    slices,
    orderEndsAt: vocabCorpusSize(),
    minPerSlice: Number.isFinite(minPerSlice) ? minPerSlice : 0,
    requiredPerSlice,
    feasible: slices.length > 0 && shortfall === 0,
    shortfall,
  };
}

/** Feasibility for every level the milestones name, easiest first. */
export function vocabLevelReport(): VocabFeasibility[] {
  return VOCAB_CANDIDATE_LEVELS.map((level) => vocabFeasibility(level));
}

export function vocabCoverage(level: number): VocabCoverage {
  const safe = safeVocabLevel(level);
  const pool = vocabPool();
  const slices = vocabSlices(safe).map((range) => ({
    ...range,
    words: pool.filter((row) => row.rank >= range.from && row.rank <= range.to).length,
  }));
  const usable = slices.reduce((sum, slice) => sum + slice.words, 0);
  return { level: safe, pool: usable, maxItems: Math.min(VOCAB_ITEMS_PER_SET, usable), slices };
}
