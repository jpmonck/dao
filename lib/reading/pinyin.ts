/**
 * Shared plumbing for character-pronunciation questions.
 *
 * Both reading measurements ask the same elementary question — "how does this
 * character sound?" — and both have to get the answer from the same spine and
 * avoid the same unfair characters. Keeping that in one place means a fix to the
 * polyphone list reaches every drill.
 *
 * Server-side only: it reads `content/generated/characters.json`.
 */
import fs from "node:fs";
import path from "node:path";

export interface SpineEntry {
  pinyin: string;
  /** Syllabus band; 1 is the first 246 characters, 7 the long tail. */
  band: number;
}

/**
 * Characters with more than one common reading.
 *
 * The spine carries one reading per spelling, so a question about 长 would mark
 * one of the two correct answers wrong. Excluding them costs a few sample slots
 * and removes a class of unfair questions. The set is deliberately broad: a
 * character wrongly left out only makes the sample smaller.
 */
export const MULTI_READING = new Set(
  (
    "行长重中还得地都差干相数应种少好分觉空兴便假降强曲圈传藏曾大会为与只着过和乐看说给吧呢啊" +
    "调朝倒当斗恶发方更广号几教结解尽卷难宁片任散扫色盛似宿弹挑系吓鲜血要载占折正转切量关" +
    "了 的 作 大 会 卡 劲 参 差 圈 埋 处 夹 奔 妻 宁 屏 岗 帖 幢 扒 担 拆 拧 挡 挣 搁 撒 擂 笼 累" +
    "缝 背 脏 膊 薄 蔫 薄 藏 血 行 观 角 论 识 说 责 贵 赞 趟 距 踏 蹲 轧 载 转 辟 逮 邮 重 钉 长"
  )
    .split("")
    .filter((character) => character !== " "),
);

let spineCache: Map<string, SpineEntry> | null = null;

/**
 * Character pinyin, from `content/generated/characters.json`.
 *
 * The frequency order was the obvious source and the wrong one: single-character
 * entries there carry corpus readings, so 个 came back as *gě* and 约 as *yāo*.
 * The character spine is the syllabus's own table and gives gè and yuē.
 */
export function readSpine(): Map<string, SpineEntry> {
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
    // No spine on this checkout: no character questions, and every item that
    // needs them drops out rather than asking a short sample.
  }
  spineCache = map;
  return map;
}

export function isHanzi(character: string): boolean {
  return /[\u4e00-\u9fff]/.test(character);
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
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
 * The character's options: the true answer plus three syllables from the pool.
 *
 * The pool is meant to be syllables the reader has just met in the same text, so
 * a distractor is a plausible misreading rather than an obviously foreign
 * syllable. Returns `null` when the pool cannot supply three distinct ones — the
 * caller drops the question rather than shipping a two-option item.
 */
export function fourPinyin(
  answer: string,
  pool: readonly string[],
  random: () => number,
): { options: string[]; answerIndex: number } | null {
  const options = [answer];
  let guard = 0;
  while (options.length < 4 && guard < 400 && pool.length > 0) {
    guard += 1;
    const candidate = pool[Math.floor(random() * pool.length)]!;
    if (!candidate || options.includes(candidate)) continue;
    options.push(candidate);
  }
  if (options.length < 4) return null;
  const ordered = shuffle(options, random);
  return { options: ordered, answerIndex: ordered.indexOf(answer) };
}
