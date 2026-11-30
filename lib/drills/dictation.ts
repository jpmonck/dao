/**
 * Dictation items, drawn from the authored dialogue corpus.
 *
 * Server-side only: it reads the dialogue packs from disk. The grading lives in
 * `dictation-grade.ts`, which the browser imports instead.
 *
 * Items are ordered by length, not shuffled randomly, because dictation has a
 * difficulty axis that random selection destroys: three characters is a
 * different exercise from twelve. A set walks upward from the shortest lines so
 * a beginner is not handed a sentence they cannot hold in working memory.
 */
import type { HskBand } from "@/content/schema";

import { dialogueAudioForText } from "@/lib/audio/dialogue-audio";
import { getDialoguePacks } from "@/lib/content/dialogues";
import { getCharacterRow } from "@/lib/content/load";

export interface DictationItem {
  id: string;
  band: HskBand;
  unitId: string;
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
  /** Recorded clip for this exact line, when one was generated. */
  audio?: string;
  /** Characters in the line, punctuation excluded. */
  length: number;
  /** Pinyin for every character in the line and its likely homophones. */
  charPinyin: Record<string, string>;
}

export interface DictationCoverage {
  band: HskBand;
  lines: number;
  maxItems: number;
  /** Longest line the band can offer, in characters. */
  longest: number;
}

const BANDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
const MAX_ITEMS = 40;
const PUNCTUATION = /[\s，。！？、；：""''（）《》…—·,\.!\?;:'"()\[\]{}\-]/g;

function isBand(value: number): value is HskBand {
  return BANDS.includes(value);
}

function mulberry32(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function charactersOf(hanzi: string): string[] {
  return [...hanzi.replace(PUNCTUATION, "")];
}

interface Line {
  unitId: string;
  band: HskBand;
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

let cache: Map<HskBand, Line[]> | null = null;

function linesByBand(): Map<HskBand, Line[]> {
  if (cache) return cache;
  const byBand = new Map<HskBand, Line[]>();
  for (const pack of getDialoguePacks()) {
    if (!isBand(pack.band)) continue;
    const list = byBand.get(pack.band) ?? [];
    const seen = new Set(list.map((line) => line.hanzi));
    for (const dialogue of pack.dialogues) {
      for (const turn of dialogue.turns ?? []) {
        const hanzi = (turn.hanzi ?? "").trim();
        const en = (turn.en ?? "").trim();
        if (!hanzi || !en) continue;
        const length = charactersOf(hanzi).length;
        // Two characters is a word, not a dictation; over twenty is a paragraph
        // nobody should be asked to hold in memory.
        if (length < 3 || length > 20) continue;
        if (seen.has(hanzi)) continue;
        seen.add(hanzi);
        list.push({
          unitId: dialogue.unitId,
          band: pack.band,
          speaker: turn.speaker === "B" ? "B" : "A",
          hanzi,
          pinyin: (turn.pinyin ?? "").trim(),
          en,
        });
      }
    }
    if (list.length > 0) byBand.set(pack.band, list);
  }
  cache = byBand;
  return cache;
}

let pinyinCache: Map<string, string> | null = null;

/** Character to pinyin, from the lexicon and the character table. */
function pinyinOf(character: string): string | undefined {
  if (!pinyinCache) {
    pinyinCache = new Map<string, string>();
  }
  const cached = pinyinCache.get(character);
  if (cached) return cached;
  const row = getCharacterRow(character);
  const pinyin = row?.pinyin?.trim().split(/\s+/)[0];
  if (pinyin) pinyinCache.set(character, pinyin);
  return pinyin ?? undefined;
}

/**
 * Pinyin for the line's characters, plus any character in the band's material
 * that sounds the same.
 *
 * Bounded to the band's own lines so the payload stays a few kilobytes: a
 * learner typing a homophone is typing a character they have met, and this is
 * enough to catch 的/得/地 without shipping a 9,000-entry dictionary.
 */
function homophoneTable(lines: readonly Line[], target: readonly string[]): Record<string, string> {
  const table: Record<string, string> = {};
  const byPinyin = new Map<string, string[]>();

  for (const line of lines) {
    for (const character of charactersOf(line.hanzi)) {
      const pinyin = pinyinOf(character);
      if (!pinyin) continue;
      const group = byPinyin.get(pinyin);
      if (group) {
        if (!group.includes(character)) group.push(character);
      } else {
        byPinyin.set(pinyin, [character]);
      }
    }
  }

  for (const character of target) {
    const pinyin = pinyinOf(character);
    if (!pinyin) continue;
    for (const sibling of byPinyin.get(pinyin) ?? []) {
      table[sibling] = pinyin;
    }
  }
  return table;
}

export interface GenerateDictationOptions {
  band: HskBand;
  count: number;
  seed: number;
}

/**
 * A set of dictation items, walking from short to long.
 *
 * The seed rotates which lines appear, not their order: a learner who takes the
 * same set twice gets the same progression and different sentences.
 */
export function generateDictation(options: GenerateDictationOptions): DictationItem[] {
  if (!isBand(options.band)) return [];
  const wanted = Math.min(MAX_ITEMS, Math.max(0, Math.floor(options.count)));
  if (wanted === 0) return [];

  const lines = linesByBand().get(options.band) ?? [];
  if (lines.length === 0) return [];

  const random = mulberry32(options.seed);
  const sorted = [...lines].sort((a, b) => {
    const length = charactersOf(a.hanzi).length - charactersOf(b.hanzi).length;
    return length !== 0 ? length : a.hanzi.localeCompare(b.hanzi, "zh");
  });

  // Take a contiguous window that walks upward in length. Starting at the
  // shortest line every time would drill 你好！ forever; rotating the window
  // keeps the difficulty band moving without ever dropping to a random order.
  const span = Math.max(1, Math.min(wanted, sorted.length));
  const start = Math.floor(random() * Math.max(1, sorted.length - span));
  const picked = sorted.slice(start, start + span);

  return picked.map((line, index) => {
    const target = charactersOf(line.hanzi);
    return {
      id: `dict-${options.band}-${options.seed}-${index}`,
      band: options.band,
      unitId: line.unitId,
      speaker: line.speaker,
      hanzi: line.hanzi,
      pinyin: line.pinyin,
      en: line.en,
      audio: dialogueAudioForText(line.unitId, line.hanzi) ?? undefined,
      length: target.length,
      charPinyin: homophoneTable(lines, target),
    };
  });
}

export function dictationCoverage(band: HskBand): DictationCoverage {
  const lines = linesByBand().get(band) ?? [];
  return {
    band,
    lines: lines.length,
    maxItems: Math.min(MAX_ITEMS, lines.length),
    longest: lines.reduce((longest, line) => Math.max(longest, charactersOf(line.hanzi).length), 0),
  };
}
