/**
 * Unseen news items, and the questions asked about them.
 *
 * `script.char-1800` is the first script milestone that is about reading a real
 * text rather than recognising words in isolation: an unseen 150-character news
 * item, 95% of characters recognised, 80% of compounds glossed. This module
 * builds that test from the item itself.
 *
 * The two questions are deliberately different:
 *
 * - Characters are asked by pronunciation. You are shown one character from the
 *   text and four pinyin; reading a character is knowing how it sounds. Characters
 *   with more than one common reading are excluded, because the corpus gives one
 *   reading per spelling and asking 行 while the text means háng would test the
 *   corpus, not the reader.
 * - Compounds are asked by sense, in the four-gloss format the vocabulary drill
 *   uses, with distractors drawn from other compounds in the same item. A gloss
 *   borrowed from a rarer word would be a clue rather than a distractor.
 *
 * Sampling is even through the text rather than the first twenty characters, and
 * fixed per item, so every sitting asks the same questions about the same words.
 * That is deliberate: it makes the second sitting worthless as evidence — the
 * pinyin and glosses have already been on screen — and the evidence rule takes
 * only the first answer to each question.
 *
 * Server-side only: it reads the item file and the frequency order from disk.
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
  NEWS_CHAR_QUESTIONS,
  NEWS_MIN_CHARS,
  NEWS_WORD_QUESTIONS,
} from "@/lib/reading/news-shared";

export interface NewsSource {
  id: string;
  title: string;
  summary: string;
  hanzi: string;
  en: string;
  /**
   * The ten compounds asked about, written down rather than discovered.
   *
   * The first version segmented each text automatically and produced questions
   * like 三条 glossed "three of a kind" — a dictionary sense that has nothing to
   * do with 三条地铁线. A word list per item is ten lines of authoring and is the
   * only way to know that the sense asked for is the sense the text uses.
   */
  compoundWords: string[];
}

export interface NewsCharQuestion {
  /** `{item}.c.{n}` — the practice-log exercise id. */
  id: string;
  char: string;
  pinyin: string;
  options: string[];
  answerIndex: number;
}

export interface NewsWordQuestion {
  /** `{item}.w.{n}` — the practice-log exercise id. */
  id: string;
  word: string;
  gloss: string;
  options: string[];
  answerIndex: number;
}

export interface NewsItem extends NewsSource {
  /** Hanzi in the text, punctuation excluded. */
  characters: number;
  /** Distinct hanzi in the text. */
  distinct: number;
  /** Distinct characters the frequency order can pronounce. */
  askable: number;
  chars: NewsCharQuestion[];
  words: NewsWordQuestion[];
}

/**
 * Characters with more than one common reading.
 *
 * The order file carries one reading per spelling, so a question about 长 would
 * mark one of the two correct answers wrong. Excluding them costs a few sample
 * slots and removes a class of unfair questions. The set is deliberately broad:
 * a character wrongly left out only makes the sample smaller.
 */
interface OrderEntry {
  hanzi: string;
  pinyin: string;
  gloss: string;
  rank: number;
}

let cache: { items: NewsItem[]; order: Map<string, OrderEntry> } | null = null;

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
    const pinyin = raw.pinyin;
    const gloss = raw.gloss;
    if (typeof hanzi !== "string" || typeof pinyin !== "string" || typeof gloss !== "string") continue;
    if (!pinyin.trim() || !gloss.trim()) continue;
    if (map.has(hanzi)) continue;
    map.set(hanzi, {
      hanzi,
      pinyin,
      gloss,
      rank: typeof raw.rank === "number" ? raw.rank : Number.MAX_SAFE_INTEGER,
    });
  }
  return map;
}

function readSources(): NewsSource[] {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "reading", "news.json"), "utf8"),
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
        compoundWords: Array.isArray(item.words)
          ? (item.words as unknown[]).filter((word): word is string => typeof word === "string")
          : [],
      }));
  } catch {
    return [];
  }
}

/** Hanzi only: punctuation would let a short text pass as a 150-character item. */
export function countNewsCharacters(text: string): number {
  let count = 0;
  for (const character of text) if (isHanzi(character)) count += 1;
  return count;
}

/**
 * The compounds in a text, longest match first, left to right.
 *
 * This is the same greedy reading the coverage engine uses, kept local because
 * the only thing this module needs is a list of multi-character words the order
 * can gloss — not their positions or their coverage status.
 */
function compoundsOf(text: string, order: Map<string, OrderEntry>): string[] {
  const found: string[] = [];
  let index = 0;
  while (index < text.length) {
    let matched = 0;
    for (const length of [4, 3, 2]) {
      if (index + length > text.length) continue;
      const window = text.slice(index, index + length);
      if (![...window].every(isHanzi)) continue;
      const entry = order.get(window);
      // A single-character "compound" is a character question, not a word one.
      if (length >= 2 && entry && entry.gloss.trim()) {
        found.push(window);
        matched = length;
        break;
      }
    }
    index += matched || 1;
  }
  return found;
}

function buildCharacters(text: string, random: () => number): NewsCharQuestion[] {
  const spine = readSpine();
  const distinct = [...new Set([...text].filter(isHanzi))];
  const askable = distinct.filter((character) => {
    if (MULTI_READING.has(character)) return false;
    return Boolean(spine.get(character)?.pinyin);
  });

  // Even through the text: take the candidates in order and stride, so the
  // sample is not the opening sentence twenty times.
  const stride = Math.max(1, Math.floor(askable.length / NEWS_CHAR_QUESTIONS));
  const spread = askable.filter((_, index) => index % stride === 0).slice(0, NEWS_CHAR_QUESTIONS);
  const chosen = spread.length >= NEWS_CHAR_QUESTIONS ? spread : askable.slice(0, NEWS_CHAR_QUESTIONS);
  const jittered = shuffle(chosen, random);

  // Distractor pinyin come from the same text, so they are syllables a reader of
  // this item has actually met.
  const pool = askable
    .map((character) => spine.get(character)!.pinyin)
    .filter((pinyin) => pinyin.length > 0);

  return jittered.flatMap((character, index) => {
    const answer = spine.get(character)!.pinyin;
    const built = fourPinyin(answer, pool, random);
    if (!built) return [];
    return [
      {
        id: `${index + 1}`,
        char: character,
        pinyin: answer,
        options: built.options,
        answerIndex: built.answerIndex,
      },
    ];
  });
}

function buildWords(
  source: NewsSource,
  order: Map<string, OrderEntry>,
  random: () => number,
): NewsWordQuestion[] {
  // Declared words only, in the author's order. A word that is not in the text,
  // or that the order cannot gloss, drops the whole item: a 10-item bar computed
  // from 9 questions is a different bar.
  const chosen = source.compoundWords.filter(
    (word) => word.length >= 2 && source.hanzi.includes(word) && order.get(word)?.gloss.trim(),
  );
  if (chosen.length < NEWS_WORD_QUESTIONS) return [];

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

function build(): { items: NewsItem[]; order: Map<string, OrderEntry> } {
  if (cache) return cache;
  const order = readOrder();
  const items = readSources().map((source) => {
    const random = mulberry32(source.id.length * 7919 + countNewsCharacters(source.hanzi));
    const chars = buildCharacters(source.hanzi, random);
    const words = buildWords(source, order, random);
    const distinct = new Set([...source.hanzi].filter(isHanzi));
    return {
      ...source,
      characters: countNewsCharacters(source.hanzi),
      distinct: distinct.size,
      askable: [...distinct].filter((character) => readSpine().get(character)?.pinyin).length,
      chars,
      words,
    };
  });
  // An item that cannot supply a full sample is not askable at all: a 20-item bar
  // computed from 12 questions is a different bar.
  const usable = items.filter(
    (item) =>
      item.characters >= NEWS_MIN_CHARS &&
      item.chars.length === NEWS_CHAR_QUESTIONS &&
      item.words.length === NEWS_WORD_QUESTIONS,
  );
  cache = { items, order };
  return { items, order };
}

/** Every item, including any that failed to supply a full sample (for the report). */
export function newsItems(): NewsItem[] {
  return build().items;
}

/** Only the items that can actually be asked. */
export function askableNewsItems(): NewsItem[] {
  return build().items.filter(
    (item) =>
      item.characters >= NEWS_MIN_CHARS &&
      item.chars.length === NEWS_CHAR_QUESTIONS &&
      item.words.length === NEWS_WORD_QUESTIONS,
  );
}

export function newsItem(id: string): NewsItem | null {
  return askableNewsItems().find((item) => item.id === id) ?? null;
}
