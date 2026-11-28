/**
 * Character recognition items.
 *
 * Two prompts, both built from the generated character data:
 *
 *   read       see a character, produce its reading, pick its sense.
 *   decompose  see an unseen character, name the part that carries the meaning
 *              and the part that carries the sound.
 *
 * Server-side only: it reads the character index and the word list from disk.
 * The grading lives in `script-grade.ts`, which the browser imports instead.
 *
 * Two decisions worth stating, because both are places this could quietly lie:
 *
 * 1. Readings are not read off the index. The index stores one pinyin per
 *    character, so 了 would be asked as liǎo and marked wrong for le. Instead
 *    the accepted set is derived from the syllabus word list, where 为了 and
 *    了解 disagree on purpose. Any attested reading counts as right.
 * 2. Sets walk the frequency order instead of sampling it. A contiguous window
 *    keeps a set inside one difficulty band, and the stride means five sets cover
 *    five disjoint blocks rather than re-drawing the same easy characters.
 */
import type { HskBand } from "@/content/schema";

import { getCharacterGraph, getWords, listCharacters, listRadicals } from "@/lib/content/load";
import { analyzeSyllable, splitSyllables } from "@/lib/content/pinyin";
import { mulberry32 } from "@/lib/drills/minimal-pairs";

export type ScriptMode = "read" | "decompose";

/** Characters that carry a meaning in the graph, split for the prompt. */
export interface DecompositionPart {
  glyph: string;
  meaning: string;
}

export interface ReadPrompt {
  /** Unique per question; the hanzi is the exercise id in the log. */
  id: string;
  hanzi: string;
  band: HskBand;
  /** Every reading the syllabus attests, tone-marked. Any one is correct. */
  readings: string[];
  /** The canonical reading, shown in feedback. */
  pinyin: string;
  /** Short sense, e.g. "to be" rather than a CC-CEDICT paragraph. */
  gloss: string;
  glossOptions: string[];
  /** Index of `gloss` inside `glossOptions`. */
  glossIndex: number;
}

export interface DecomposePrompt {
  id: string;
  hanzi: string;
  band: HskBand;
  pinyin: string;
  gloss: string;
  /** "Which part carries the meaning?" — null when the graph has no semantic part. */
  meaning: {
    options: string[];
    index: number;
    answer: string;
    answerMeaning: string;
  } | null;
  /** "Which part carries the sound?" — only asked when the cue is strong. */
  sound: {
    options: string[];
    index: number;
    answer: string;
    /** "exact" means the component is the whole syllable; "syllable" means it names it. */
    cue: string;
  } | null;
  /** Every component, for the answer reveal. */
  components: Array<{ glyph: string; meaning: string; role: string }>;
}

const MAX_READ_ITEMS = 20;
const MAX_DECOMPOSE_ITEMS = 20;
/** The decomposition test asks for characters beyond the first hundred. */
const DECOMPOSE_MIN_BAND = 3;
const DECOMPOSE_MAX_BAND = 6;

/**
 * Meanings for the radicals that actually show up in the decomposition pool.
 *
 * The graph's glosses for radicals are sometimes a dictionary entry rather than
 * a meaning (冫 is defined as "ice radical in Chinese characters..."), which is
 * unusable as feedback. These cover 85% of the pool; the long tail falls back to
 * the graph gloss with its annotation stripped.
 */
const RADICAL_MEANING: Record<string, string> = {
  扌: "hand",
  氵: "water",
  木: "wood, tree",
  亻: "person",
  口: "mouth",
  月: "flesh, body",
  辶: "walking, motion",
  讠: "speech",
  纟: "silk, thread",
  阝: "mound, city",
  土: "earth",
  贝: "shell, money",
  宀: "roof",
  心: "heart",
  艹: "grass, plant",
  女: "woman",
  日: "sun",
  忄: "heart, feeling",
  刂: "knife, cutting",
  火: "fire",
  禾: "grain",
  竹: "bamboo",
  钅: "metal",
  石: "stone",
  力: "strength",
  页: "head",
  广: "shelter",
  米: "rice",
  厂: "cliff",
  车: "vehicle",
  尸: "body, dwelling",
  巾: "cloth",
  疒: "illness",
  目: "eye",
  彳: "step, movement",
  犭: "animal",
  冫: "ice, cold",
  王: "jade, king",
  饣: "food",
  囗: "enclosure",
  大: "big",
  皿: "vessel",
  礻: "spirit, rite",
  衤: "clothing",
  门: "door",
  马: "horse",
  又: "hand, again",
  弓: "bow",
  灬: "fire",
  欠: "breath, lack",
  酉: "wine, vessel",
  虫: "insect",
  寸: "inch, hand",
  穴: "cave, hole",
  耳: "ear",
  走: "run, walk",
  雨: "rain",
  糸: "silk",
  山: "mountain",
  人: "person",
};

function isBand(value: number): value is HskBand {
  return Number.isInteger(value) && value >= 1 && value <= 7;
}

/**
 * A short, usable sense.
 *
 * The index carries CC-CEDICT glosses: several senses, bracketed pinyin, and
 * register notes. A four-option question needs the first sense and nothing else,
 * or the options are unreadable and the answer leaks through length.
 */
export function shortGloss(raw: string): string {
  let text = (raw ?? "").trim();
  if (!text) return "";
  text = text.replace(/\[[^\]]*\]/g, "");
  text = text.replace(/\([^)]*\)/g, "");
  text = text.split(/[;；]/)[0] ?? "";
  text = text.replace(/^["'“”]+|["'“”]+$/g, "");
  text = text.split(/[,，、]/)[0] ?? text;
  text = text.replace(/\s+/g, " ").trim();
  text = text.replace(/[,，、:：]\s*$/, "");
  if (text.length > 34) {
    const cut = text.slice(0, 34);
    const space = cut.lastIndexOf(" ");
    text = `${(space > 12 ? cut.slice(0, space) : cut).trim()}…`;
  }
  return text.trim();
}

/** Same-sounding senses are not distractors: they make the item unanswerable. */
const GLOSS_STOPWORDS = new Set(["to", "a", "an", "the", "be", "of", "in", "for", "s"]);

function glossKey(gloss: string): string {
  return gloss
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 0 && !GLOSS_STOPWORDS.has(word))
    .join(" ");
}

export function competingGloss(a: string, b: string): boolean {
  const left = glossKey(a);
  const right = glossKey(b);
  if (!left || !right) {
    // A sense made only of function words ("of", "to be") has no content word
    // to compare, so fall back to the whole string rather than rejecting every
    // possible distractor, which would leave the item with one option.
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  if (left === right) return true;
  if (left.includes(right) || right.includes(left)) return true;
  return left.split(" ")[0] === right.split(" ")[0];
}

// ---------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------

let readingsCache: Map<string, Array<{ syllable: string; count: number }>> | null = null;

/**
 * Every reading each character takes somewhere in the syllabus word list, with
 * how often it does.
 *
 * Derived rather than curated: a word's `chars` array is aligned with its
 * pinyin syllables, so 为了 (wèi le) and 了解 (liǎo jiě) contribute both of 了's
 * readings without anyone maintaining a polyphony table. Words whose arrays do
 * not line up are skipped rather than guessed at.
 */
function readingsByChar(): Map<string, Array<{ syllable: string; count: number }>> {
  if (readingsCache) return readingsCache;
  const counted = new Map<string, Map<string, number>>();
  for (const word of getWords()) {
    const syllables = splitSyllables(word.pinyin);
    if (word.chars.length !== syllables.length) continue;
    for (let index = 0; index < word.chars.length; index += 1) {
      const character = word.chars[index]!;
      const syllable = syllables[index]!;
      const bySyllable = counted.get(character) ?? new Map<string, number>();
      bySyllable.set(syllable, (bySyllable.get(syllable) ?? 0) + 1);
      counted.set(character, bySyllable);
    }
  }

  const map = new Map<string, Array<{ syllable: string; count: number }>>();
  for (const [character, bySyllable] of counted) {
    map.set(
      character,
      [...bySyllable.entries()]
        .map(([syllable, count]) => ({ syllable, count }))
        .sort((a, b) => b.count - a.count || a.syllable.localeCompare(b.syllable, "zh")),
    );
  }
  readingsCache = map;
  return map;
}

/**
 * A reduced variant needs this share of the character's occurrences to count.
 *
 * Below it, the reading is a neutral-tone reduction that turns up inside one
 * compound (是 is shi in a single attested word, against 24 shì). Accepting it
 * would let a learner pass the reading question without ever typing a tone,
 * which is half of what the milestone is testing. Full-tone alternates are kept
 * regardless: 还 is genuinely hái and huán, and one of them is not a mistake.
 */
const MIN_REDUCED_SHARE = 0.2;

function acceptedReadings(
  character: string,
  indexPinyin: string,
  table: Map<string, Array<{ syllable: string; count: number }>>,
): string[] {
  const entries = table.get(character) ?? [];
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  const kept = entries
    .filter((entry) => {
      if (entry.syllable === indexPinyin) return true;
      if (analyzeSyllable(entry.syllable).tone !== 0) return true;
      return total > 0 && entry.count / total >= MIN_REDUCED_SHARE;
    })
    .map((entry) => entry.syllable);
  if (!kept.includes(indexPinyin)) kept.unshift(indexPinyin);
  return [...new Set(kept)];
}

// ---------------------------------------------------------------------------
// Read mode
// ---------------------------------------------------------------------------

interface ReadCandidate {
  hanzi: string;
  band: HskBand;
  rank: number;
  gloss: string;
  pinyin: string;
  readings: string[];
}

let readPoolCache: ReadCandidate[] | null = null;

/**
 * The sense the course teaches a character, where the character is also a
 * syllabus word.
 *
 * The index gloss is CC-CEDICT's first line for the character, which is
 * sometimes a fringe sense: 当 comes out as "dong" (the bell) rather than "to
 * be". Where a single-character word exists, its syllabus sense is the one the
 * learner has actually met, so it wins.
 */
function syllabusGlosses(): Map<string, string> {
  const map = new Map<string, string>();
  for (const word of getWords()) {
    if (word.hanzi.length !== 1) continue;
    if (map.has(word.hanzi)) continue;
    const gloss = shortGloss(word.meanings[0] ?? "");
    if (gloss) map.set(word.hanzi, gloss);
  }
  return map;
}

function readPool(): ReadCandidate[] {
  if (readPoolCache) return readPoolCache;
  const table = readingsByChar();
  const taught = syllabusGlosses();
  const { rows } = listCharacters({ limit: 20000 });
  const pool: ReadCandidate[] = [];
  for (const row of rows) {
    if (row.frequencyRank === null) continue;
    if (row.band === null) continue;
    if (!row.pinyin) continue;
    if ([...row.hanzi].length !== 1) continue;
    // Only characters the course teaches as a word on their own. 么 is not a
    // word, and glossing it "exclamatory final particle" tests the dictionary
    // rather than the learner; 什么 is where 么 is actually met. This also
    // means the sense shown is the sense the syllabus gives it.
    const gloss = taught.get(row.hanzi);
    if (!gloss) continue;
    pool.push({
      hanzi: row.hanzi,
      band: row.band,
      rank: row.frequencyRank,
      gloss,
      pinyin: row.pinyin,
      readings: acceptedReadings(row.hanzi, row.pinyin, table),
    });
  }
  pool.sort((a, b) => a.rank - b.rank || a.hanzi.localeCompare(b.hanzi, "zh"));
  readPoolCache = pool;
  return pool;
}

function pickGlosses(origin: ReadCandidate, pool: readonly ReadCandidate[], random: () => number): {
  options: string[];
  index: number;
} {
  // Distractors come from nearby frequencies: a sense from a character the
  // learner has never met is a give-away, not a choice.
  const window = pool.filter(
    (row) =>
      row.hanzi !== origin.hanzi &&
      Math.abs(row.rank - origin.rank) <= 400 &&
      !competingGloss(row.gloss, origin.gloss),
  );
  const fallback = pool.filter(
    (row) => row.hanzi !== origin.hanzi && !competingGloss(row.gloss, origin.gloss),
  );

  const options: string[] = [origin.gloss];
  const poolToUse = window.length >= 24 ? window : fallback;
  let guard = 0;
  while (options.length < 4 && guard < 400) {
    guard += 1;
    const candidate = poolToUse[Math.floor(random() * poolToUse.length)]?.gloss;
    if (!candidate) continue;
    if (!options.includes(candidate)) options.push(candidate);
  }

  // Shuffle deterministically so the answer is not always first.
  for (let index = options.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = options[index]!;
    options[index] = options[swap]!;
    options[swap] = held;
  }
  return { options, index: options.indexOf(origin.gloss) };
}

export interface GenerateReadOptions {
  band: HskBand;
  count?: number;
  seed?: number;
}

/** A set of characters to read, walking frequency order within the band cap. */
export function generateRead(options: GenerateReadOptions): ReadPrompt[] {
  const band = isBand(options.band) ? options.band : 1;
  const count = Math.min(MAX_READ_ITEMS, Math.max(1, Math.floor(options.count ?? MAX_READ_ITEMS)));
  const seed = Math.max(1, Math.floor(options.seed ?? 1));

  // A band means that band, not "everything below it": with a cap, every band's
  // set started at the top of the frequency list and band 6 was testing 但 and
  // 么. Walking one band's own pool is what makes the selector mean something.
  const available = readPool().filter((row) => row.band === band);
  if (available.length === 0) return [];

  const span = Math.min(count, available.length);
  const stride = Math.max(1, available.length - span + 1);
  const start = ((seed - 1) * count) % stride;
  const picked = available.slice(start, start + span);

  return picked.map((candidate, index) => {
    const random = mulberry32(seed * 1000 + index);
    const { options: glossOptions, index: glossIndex } = pickGlosses(candidate, available, random);
    return {
      id: `read:${candidate.hanzi}`,
      hanzi: candidate.hanzi,
      band: candidate.band,
      readings: candidate.readings,
      pinyin: candidate.pinyin,
      gloss: candidate.gloss,
      glossOptions,
      glossIndex,
    };
  });
}

export interface ReadCoverage {
  band: HskBand;
  /** Characters in this band that are also words on their own, so they can be asked. */
  pool: number;
  maxItems: number;
}

export function readCoverage(band: HskBand): ReadCoverage {
  const safe = isBand(band) ? band : 1;
  const pool = readPool().filter((row) => row.band === safe).length;
  return { band: safe, pool, maxItems: Math.min(MAX_READ_ITEMS, pool) };
}

// ---------------------------------------------------------------------------
// Decompose mode
// ---------------------------------------------------------------------------

interface DecomposeCandidate {
  hanzi: string;
  band: HskBand;
  rank: number;
  pinyin: string;
  gloss: string;
  components: Array<{ glyph: string; meaning: string; role: string }>;
  semantic: { glyph: string; meaning: string } | null;
  /** The graph's sound cue, and how reliable it is. */
  phonetic: { glyph: string; cue: string } | null;
}

let decomposePoolCache: DecomposeCandidate[] | null = null;

function meaningOf(glyph: string, gloss: string | null | undefined): string {
  const known = RADICAL_MEANING[glyph];
  if (known) return known;
  const cleaned = shortGloss(gloss ?? "");
  return cleaned || "a meaning component";
}

function decomposePool(): DecomposeCandidate[] {
  if (decomposePoolCache) return decomposePoolCache;
  const { rows } = listCharacters({ limit: 20000 });
  const pool: DecomposeCandidate[] = [];

  for (const row of rows) {
    if (row.frequencyRank === null) continue;
    if (row.band === null) continue;
    if (row.band < DECOMPOSE_MIN_BAND || row.band > DECOMPOSE_MAX_BAND) continue;
    if (!row.pinyin) continue;
    const graph = getCharacterGraph(row.hanzi);
    if (!graph) continue;
    const components = graph.components
      .filter((component) => component.char.trim().length > 0)
      .map((component) => ({
        glyph: component.char,
        meaning: meaningOf(component.char, component.gloss),
        role: component.role,
      }));
    if (components.length < 2) continue;

    const semantic = components.find(
      (component) => component.role === "semantic" || component.role === "both",
    );
    if (!semantic) continue;
    // Only radicals with a name we can actually give back. Without this the
    // question can ask a beginner to pick the "pig snout" in 当, which is real
    // etymology and useless pedagogy. It also guarantees usable feedback.
    const semanticMeaning = RADICAL_MEANING[semantic.glyph];
    if (!semanticMeaning) continue;

    // A one-component character cannot be decomposed, and the answer must not
    // also be the character itself.
    if (components.every((component) => component.glyph === row.hanzi)) continue;

    pool.push({
      hanzi: row.hanzi,
      band: row.band,
      rank: row.frequencyRank,
      pinyin: row.pinyin,
      gloss: shortGloss(row.gloss) || row.hanzi,
      components,
      semantic: { glyph: semantic.glyph, meaning: semanticMeaning },
      phonetic: graph.phonetic
        ? { glyph: graph.phonetic.char, cue: graph.phonetic.cue }
        : null,
    });
  }

  pool.sort((a, b) => a.rank - b.rank || a.hanzi.localeCompare(b.hanzi, "zh"));
  decomposePoolCache = pool;
  return pool;
}

let radicalPoolCache: string[] | null = null;

function commonRadicals(): string[] {
  if (radicalPoolCache) return radicalPoolCache;
  radicalPoolCache = listRadicals()
    .slice(0, 90)
    .map((row) => row.radical)
    .filter((glyph) => glyph.length === 1);
  return radicalPoolCache;
}

function pickGlyphs(
  answer: string,
  excluded: ReadonlySet<string>,
  source: readonly string[],
  random: () => number,
): { options: string[]; index: number } {
  const options: string[] = [answer];
  const usable = source.filter((glyph) => glyph !== answer && !excluded.has(glyph));
  let guard = 0;
  while (options.length < 4 && guard < 400) {
    guard += 1;
    const candidate = usable[Math.floor(random() * usable.length)];
    if (!candidate) continue;
    if (!options.includes(candidate)) options.push(candidate);
  }
  for (let index = options.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = options[index]!;
    options[index] = options[swap]!;
    options[swap] = held;
  }
  return { options, index: options.indexOf(answer) };
}

export interface GenerateDecomposeOptions {
  count?: number;
  seed?: number;
}

/** A set of characters to take apart, in frequency order. */
export function generateDecompose(options: GenerateDecomposeOptions = {}): DecomposePrompt[] {
  const count = Math.min(
    MAX_DECOMPOSE_ITEMS,
    Math.max(1, Math.floor(options.count ?? MAX_DECOMPOSE_ITEMS)),
  );
  const seed = Math.max(1, Math.floor(options.seed ?? 1));
  const pool = decomposePool();
  if (pool.length === 0) return [];

  const span = Math.min(count, pool.length);
  const stride = Math.max(1, pool.length - span + 1);
  const start = ((seed - 1) * count) % stride;
  const picked = pool.slice(start, start + span);

  // Sound distractors should be productive components, not one-off glyphs from
  // obscure characters: 舜 and 亶 are never the answer a learner considers, so
  // they make the question easier without making it a test.
  const phoneticCounts = new Map<string, number>();
  for (const row of pool) {
    if (!row.phonetic) continue;
    const glyph = row.phonetic.glyph;
    phoneticCounts.set(glyph, (phoneticCounts.get(glyph) ?? 0) + 1);
  }
  const phoneticPool = [...phoneticCounts.entries()]
    .filter(([, count]) => count >= 3)
    .map(([glyph]) => glyph);

  return picked.map((candidate, index) => {
    const random = mulberry32(seed * 7919 + index);
    const own = new Set(candidate.components.map((component) => component.glyph));
    own.add(candidate.hanzi);

    const meaning = candidate.semantic
      ? (() => {
          const { options: glyphs, index: at } = pickGlyphs(
            candidate.semantic.glyph,
            own,
            commonRadicals(),
            random,
          );
          return {
            options: glyphs,
            index: at,
            answer: candidate.semantic.glyph,
            answerMeaning: candidate.semantic.meaning,
          };
        })()
      : null;

    const sound =
      candidate.phonetic && (candidate.phonetic.cue === "exact" || candidate.phonetic.cue === "syllable")
        ? (() => {
            const { options: glyphs, index: at } = pickGlyphs(
              candidate.phonetic!.glyph,
              own,
              phoneticPool,
              random,
            );
            return {
              options: glyphs,
              index: at,
              answer: candidate.phonetic!.glyph,
              cue: candidate.phonetic!.cue,
            };
          })()
        : null;

    return {
      id: `decompose:${candidate.hanzi}`,
      hanzi: candidate.hanzi,
      band: candidate.band,
      pinyin: candidate.pinyin,
      gloss: candidate.gloss,
      meaning,
      sound,
      components: candidate.components,
    };
  });
}

export interface DecomposeCoverage {
  pool: number;
  maxItems: number;
  /** Characters whose sound component is genuinely predictive, so it can be asked. */
  withSound: number;
}

export function decomposeCoverage(): DecomposeCoverage {
  const pool = decomposePool();
  return {
    pool: pool.length,
    maxItems: Math.min(MAX_DECOMPOSE_ITEMS, pool.length),
    withSound: pool.filter(
      (row) => row.phonetic !== null && (row.phonetic.cue === "exact" || row.phonetic.cue === "syllable"),
    ).length,
  };
}
