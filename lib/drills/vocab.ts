/**
 * Vocabulary size items.
 *
 * The lexicon milestones are counts of words — 500, 1,500, 4,000, 9,000 — so
 * the only honest test is an estimate. Nobody can be shown nine thousand words,
 * and a checklist you mark yourself measures confidence, not vocabulary. What
 * can be done is what vocabulary tests have always done: sample by frequency,
 * ask for the sense, and scale up with the error stated.
 *
 * Four decisions worth writing down, because each is a place this could quietly
 * inflate the number:
 *
 * 1. Sampling is stratified by frequency. A uniform draw from 9,000 ranked
 *    words is 90% rare words and estimates nothing about the words a learner
 *    actually meets; five slices of equal rank width, four items each, does.
 * 2. Distractors come from the same slice. A sense borrowed from far-rarer
 *    words is not a distractor, it is a clue, and it raises the score.
 * 3. Words whose only sense is "see 主" or "erhua variant of 玩意" are dropped.
 *    There is no meaning there to match.
 * 4. Items walk their slice rather than sampling it. Seed 1 and seed 2 test
 *    disjoint blocks, so a second set adds evidence instead of repeating it.
 *
 * Server-side only: it reads the word list from disk. The estimate that turns
 * answers into words-known lives in `local-log.ts`, which the browser imports.
 */
import { getWords } from "@/lib/content/load";
import {
  VOCAB_ITEMS_PER_SLICE,
  VOCAB_LEVELS,
  VOCAB_SLICES,
  isVocabLevel,
  safeVocabLevel,
  vocabPoint,
  vocabSlices,
  type VocabLevel,
} from "@/lib/drills/local-log";
import { competingGloss, shortGloss } from "@/lib/drills/script";
import { mulberry32 } from "@/lib/drills/minimal-pairs";

export { VOCAB_LEVELS, VOCAB_SLICES, isVocabLevel, safeVocabLevel, vocabPoint, vocabSlices };
export type { VocabLevel };

export const VOCAB_ITEMS_PER_SET = VOCAB_SLICES * VOCAB_ITEMS_PER_SLICE;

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
 */
const NOT_A_MEANING = /^(see |variant of|used in|same as|also written|old variant|erhua)\b/i;

let poolCache: VocabCandidate[] | null = null;

export function vocabPool(): VocabCandidate[] {
  if (poolCache) return poolCache;

  const ranked = getWords()
    .filter((word) => typeof word.frequency === "number" && word.frequency > 0)
    .sort(
      (a, b) =>
        (a.frequency ?? 0) - (b.frequency ?? 0) ||
        a.id.localeCompare(b.id, "en"),
    );

  // Rank over *every* ranked word, before any filtering: "the first 500 words"
  // has to mean the first 500, not the first 500 that happen to be askable.
  const seen = new Set<string>();
  const pool: VocabCandidate[] = [];
  ranked.forEach((word, index) => {
    const rank = index + 1;
    // One sense per spelling. 之 is listed twice at ranks 136 and 137; asking
    // both is asking the same word twice.
    if (seen.has(word.hanzi)) return;
    const raw = word.meanings[0] ?? "";
    if (!raw.trim() || NOT_A_MEANING.test(raw.trim())) return;
    const gloss = shortGloss(raw);
    if (!gloss) return;
    seen.add(word.hanzi);
    pool.push({
      wordId: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      band: word.band,
      rank,
      gloss,
    });
  });

  poolCache = pool;
  return pool;
}

/** How many words carry a usable frequency rank at all. */
export function vocabCorpusSize(): number {
  return getWords().filter((word) => typeof word.frequency === "number" && word.frequency > 0)
    .length;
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
