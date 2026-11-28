/**
 * Pages of literary prose, and the questions asked about them.
 *
 * `script.char-3500` is the milestone where the character curve runs out: the
 * next thousand characters are sparse and irregular, and the only honest test is
 * a page of real prose. This module builds one from an authored passage — 34
 * character pronunciations weighted to the rare end, and 8 compounds asked by
 * sense.
 *
 * The weighting is the whole design. A page of modern prose is mostly characters
 * the reader met long before 1,800, so a sample drawn evenly would report 98%
 * for a reader who stalls on every rare character and cannot in fact read the
 * page. Candidates are ordered by band and the rare ones are taken first, spread
 * evenly through the text so the sample is not one paragraph.
 *
 * Server-side only: it reads the item file, the character spine and the
 * frequency order from disk.
 */
import fs from "node:fs";
import path from "node:path";

import { mulberry32 } from "@/lib/drills/minimal-pairs";
import {
  MULTI_READING,
  fourPinyin,
  isHanzi,
  readSpine,
  shuffle,
} from "@/lib/reading/pinyin";
import {
  PROSE_CHAR_QUESTIONS,
  PROSE_MIN_CHARS,
  PROSE_WORD_QUESTIONS,
} from "@/lib/reading/prose-shared";

export interface ProseSource {
  id: string;
  title: string;
  summary: string;
  hanzi: string;
  en: string;
  /** Declared, never discovered: the sense asked for must be the sense used. */
  words: string[];
}

export interface ProseCharQuestion {
  /** `{item}.c.{n}` — the practice-log exercise id. */
  id: string;
  char: string;
  band: number;
  pinyin: string;
  options: string[];
  answerIndex: number;
}

export interface ProseWordQuestion {
  /** `{item}.w.{n}` — the practice-log exercise id. */
  id: string;
  word: string;
  gloss: string;
  options: string[];
  answerIndex: number;
}

export interface ProseItem extends Omit<ProseSource, "words"> {
  characters: number;
  distinct: number;
  /** Distinct hanzi the spine can pronounce, before polyphone exclusion. */
  askable: number;
  /** How many of the asked characters come from band 5 and up. */
  tail: number;
  chars: ProseCharQuestion[];
  words: ProseWordQuestion[];
}

interface OrderEntry {
  gloss: string;
  rank: number;
}

let cache: { items: ProseItem[]; order: Map<string, OrderEntry> } | null = null;

function readOrder(): Map<string, OrderEntry> {
  const map = new Map<string, OrderEntry>();
  let parsed: { entries?: unknown } | null = null;
  try {
    parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "vocab-order.json"), "utf8"),
    ) as { entries?: unknown };
  } catch {
    parsed = null;
  }
  if (!parsed || !Array.isArray(parsed.entries)) return map;
  for (const raw of parsed.entries as Array<Record<string, unknown>>) {
    const hanzi = raw.hanzi;
    const glossary = raw.gloss;
    if (typeof hanzi !== "string" || typeof glossary !== "string") continue;
    if (!glossary.trim()) continue;
    if (map.has(hanzi)) continue;
    map.set(hanzi, {
      gloss: glossary,
      rank: typeof raw.rank === "number" ? raw.rank : Number.MAX_SAFE_INTEGER,
    });
  }
  return map;
}

function readSources(): ProseSource[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "reading", "prose.json"), "utf8"),
    ) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return [];
    return (parsed.items as Array<Record<string, unknown>>)
      .filter(
        (item) =>
          typeof item.id === "string" &&
          typeof item.title === "string" &&
          typeof item.hanzi === "string",
      )
      .map((item) => ({
        id: item.id as string,
        title: item.title as string,
        summary: typeof item.summary === "string" ? item.summary : "",
        hanzi: item.hanzi as string,
        en: typeof item.en === "string" ? item.en : "",
        words: Array.isArray(item.words)
          ? (item.words as unknown[]).filter((word): word is string => typeof word === "string")
          : [],
      }));
  } catch {
    return [];
  }
}

/** Hanzi only: a 400-character page of punctuation is not a page. */
export function countProseCharacters(text: string): number {
  let count = 0;
  for (const character of text) if (isHanzi(character)) count += 1;
  return count;
}

/**
 * The sample: distinct characters in order of band, rarest first, then spread.
 *
 * "Spread" is a stride over the rare candidates as they appear in the text, so
 * the 34 questions do not all come from whichever paragraph happens to be
 * densest. When the rarest band cannot fill the sample the next band down is
 * used, which is why the passage is authored at literary density: an item whose
 * tail is thin reports a small `tail` count and the page test can be seen for the
 * weaker test it is.
 */
function buildCharacters(text: string, random: () => number): ProseCharQuestion[] {
  const spine = readSpine();
  const seen = new Set<string>();
  const ordered: Array<{ char: string; band: number; at: number }> = [];
  let at = 0;
  for (const character of text) {
    if (!isHanzi(character)) continue;
    at += 1;
    if (seen.has(character)) continue;
    seen.add(character);
    if (MULTI_READING.has(character)) continue;
    const entry = spine.get(character);
    if (!entry?.pinyin) continue;
    ordered.push({ char: character, band: entry.band, at });
  }

  // Rarest first, and within a band by first appearance so the stride below
  // walks the text rather than a dictionary.
  const ranked = [...ordered].sort((left, right) => right.band - left.band || left.at - right.at);
  const picked: typeof ranked = [];
  for (const band of [...new Set(ranked.map((entry) => entry.band))]) {
    if (picked.length >= PROSE_CHAR_QUESTIONS) break;
    const tier = ranked.filter((entry) => entry.band === band);
    const stride = Math.max(1, Math.floor(tier.length / (PROSE_CHAR_QUESTIONS - picked.length)));
    for (let index = 0; index < tier.length; index += stride) {
      if (picked.length >= PROSE_CHAR_QUESTIONS) break;
      picked.push(tier[index]!);
    }
    // A band whose stride over-shot still contributes its remainder in order.
    for (const entry of tier) {
      if (picked.length >= PROSE_CHAR_QUESTIONS) break;
      if (!picked.includes(entry)) picked.push(entry);
    }
  }

  const pool = ordered.map((entry) => spine.get(entry.char)!.pinyin);
  const jittered = shuffle(picked.slice(0, PROSE_CHAR_QUESTIONS), random);

  return jittered.flatMap((entry, index) => {
    const built = fourPinyin(spine.get(entry.char)!.pinyin, pool, random);
    if (!built) return [];
    return [
      {
        id: `${index + 1}`,
        char: entry.char,
        band: entry.band,
        pinyin: spine.get(entry.char)!.pinyin,
        options: built.options,
        answerIndex: built.answerIndex,
      },
    ];
  });
}

function buildWords(
  source: ProseSource,
  order: Map<string, OrderEntry>,
  random: () => number,
): ProseWordQuestion[] {
  const chosen = source.words.filter(
    (word) => word.length >= 2 && source.hanzi.includes(word) && order.get(word)?.gloss.trim(),
  );
  if (chosen.length < PROSE_WORD_QUESTIONS) return [];

  return chosen.map((word, index) => {
    const answer = order.get(word)!.gloss.trim();
    const options = [answer];
    let guard = 0;
    while (options.length < 4 && guard < 400) {
      guard += 1;
      const candidate = chosen[Math.floor(random() * chosen.length)];
      if (!candidate) break;
      const gloss = order.get(candidate)?.gloss.trim();
      if (!gloss || options.includes(gloss)) continue;
      options.push(gloss);
    }
    const ordered = shuffle(options, random);
    return {
      id: `${index + 1}`,
      word,
      gloss: answer,
      options: ordered,
      answerIndex: ordered.indexOf(answer),
    };
  });
}

function build(): { items: ProseItem[]; order: Map<string, OrderEntry> } {
  if (cache) return cache;
  const order = readOrder();
  const spine = readSpine();
  const items = readSources().map((source) => {
    const random = mulberry32(countProseCharacters(source.hanzi) * 104_729 + source.id.length * 31);
    const chars = buildCharacters(source.hanzi, random);
    const words = buildWords(source, order, random);
    const distinct = [...new Set([...source.hanzi].filter(isHanzi))];
    const { words: _declared, ...rest } = source;
    return {
      ...rest,
      characters: countProseCharacters(source.hanzi),
      distinct: distinct.length,
      askable: distinct.filter((character) => spine.get(character)?.pinyin).length,
      tail: chars.filter((question) => question.band >= 5).length,
      chars,
      words,
    };
  });
  cache = { items, order };
  return { items, order };
}

export function proseItems(): ProseItem[] {
  return build().items;
}

/** Only the pages that can supply the full sample. */
export function askableProseItems(): ProseItem[] {
  return build().items.filter(
    (item) =>
      item.characters >= PROSE_MIN_CHARS &&
      item.chars.length === PROSE_CHAR_QUESTIONS &&
      item.words.length === PROSE_WORD_QUESTIONS,
  );
}

export function proseItem(id: string): ProseItem | null {
  return askableProseItems().find((item) => item.id === id) ?? null;
}
