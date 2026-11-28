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
const MULTI_READING = new Set(
  (
    "行长重中还得地都差干相数应种少好分觉空兴便假降强曲圈传藏曾大会为与只着过和乐看说给吧呢啊" +
    "调朝倒当斗恶发方更广号几教结解尽卷难宁片任散扫色盛似宿弹挑系吓鲜血要载占折正转切量关" +
    "了 的 作 大 会 卡 劲 参 差 圈 埋 处 夹 奔 妻 宁 屏 岗 帖 幢 扒 担 拆 拧 挡 挣 搁 撒 擂 笼 累" +
    "缝 背 脏 膊 薄 蔫 薄 藏 血 行 观 角 论 识 说 责 贵 赞 趟 距 踏 蹲 轧 载 转 辟 逮 邮 重 钉 长"
  )
    .split("")
    .filter((character) => character !== " "),
);

interface OrderEntry {
  hanzi: string;
  pinyin: string;
  gloss: string;
  rank: number;
}

/** The character spine: one pinyin per character, from the syllabus. */
interface SpineEntry {
  pinyin: string;
  band: number;
}

let cache: { items: NewsItem[]; order: Map<string, OrderEntry> } | null = null;

function isHanzi(character: string): boolean {
  return /[\u4e00-\u9fff]/.test(character);
}

let spineCache: Map<string, SpineEntry> | null = null;

/**
 * Character pinyin, from `content/generated/characters.json`.
 *
 * The frequency order was the obvious source and the wrong one: single-character
 * entries there carry corpus readings, so 个 came back as *gě* and 约 as *yāo*.
 * The character spine is the syllabus's own table and gives gè and yuē. It still
 * has one reading per character, which is why `MULTI_READING` above exists.
 */
function readSpine(): Map<string, SpineEntry> {
  if (spineCache) return spineCache;
  const map = new Map<string, SpineEntry>();
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "content", "generated", "characters.json"), "utf8"),
    ) as unknown;
    if (Array.isArray(parsed)) {
      for (const raw of parsed as Array<Record<string, unknown>>) {
        const hanzi = raw.hanzi;
        const pinyin = raw.pinyin;
        if (typeof hanzi !== "string" || typeof pinyin !== "string") continue;
        if (!pinyin.trim()) continue;
        map.set(hanzi, {
          pinyin: pinyin.trim().toLowerCase(),
          band: typeof raw.band === "number" ? raw.band : 7,
        });
      }
    }
  } catch {
    // No spine on this checkout: no character questions, and `askableNewsItems`
    // drops every item rather than asking a short sample.
  }
  spineCache = map;
  return map;
}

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

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = out[index]!;
    out[index] = out[swap]!;
    out[swap] = held;
  }
  return out;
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

  return jittered.map((character, index) => {
    const answer = spine.get(character)!.pinyin;
    const options = [answer];
    let guard = 0;
    while (options.length < 4 && guard < 400 && pool.length > 0) {
      guard += 1;
      const candidate = pool[Math.floor(random() * pool.length)]!;
      if (options.includes(candidate)) continue;
      options.push(candidate);
    }
    const ordered = shuffle(options, random);
    return {
      id: `${index + 1}`,
      char: character,
      pinyin: answer,
      options: ordered,
      answerIndex: ordered.indexOf(answer),
    };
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
