/**
 * Grammar drills built from the official HSK example sentences.
 *
 * Design rules, from the research memo:
 *   - Output, not recognition, is what moves grammar knowledge. Every item asks
 *     the learner to produce or choose a form, and `translate` asks for the
 *     official sentence verbatim.
 *   - Do not test what has not been taught. A drill is only built from a
 *     grammar point in the requested band, and only from sentences that ship
 *     with an English gloss.
 *   - Never invent Chinese. Every prompt, answer, distractor and fragment is a
 *     slice of an official example. When the corpus cannot support an item we
 *     return fewer items instead of padding.
 *
 * Pure and deterministic: no `Math.random`, no database, no clock. The only
 * I/O is the same one-time read of the generated pack that `lib/content/load`
 * performs. The client must import only types from this module.
 */

import fs from "node:fs";
import path from "node:path";

import type { GrammarPoint, HskBand } from "@/content/schema";

export type ExerciseKind = "cloze" | "order" | "translate";
export type ExplanationSource = GrammarPoint["explanationSource"];

export interface ExerciseBase {
  /** Stable within a generated set; safe to use as a React key. */
  id: string;
  kind: ExerciseKind;
  grammarId: string;
  grammarTitle: string;
  grammarPattern: string | null;
  band: HskBand;
  /** Index of the source sentence within its point or dialogue. */
  exampleIndex: number;
  /** The source sentence, verbatim. */
  exampleZh: string;
  /** The official English gloss, used as the prompt. */
  prompt: string;
  explanation: string | null;
  explanationSource: ExplanationSource;
  /** The mistake this pattern usually produces, when a note exists for it. */
  trap: string | null;
  /** True only for kinds with no options. */
  openEnded: boolean;
  /**
   * Unit-scoped practice only: which unit the item is filed under, and where
   * the sentence came from.
   *
   * `grammar` is an official example; `dialogue` is an authored line from the
   * unit (or, when a unit is too thin to supply three items, from an earlier
   * unit as review). Band-wide sets leave both undefined, because they are not
   * scoped to a unit and their sentences are always official.
   */
  unitId?: string;
  source?: "grammar" | "dialogue";
  /** The unit whose dialogue supplied a `source: "dialogue"` sentence. */
  originUnitId?: string;
}

export interface ClozeExercise extends ExerciseBase {
  kind: "cloze";
  /** Official sentence with exactly one blank. */
  text: string;
  /** The blanked span, taken verbatim from the sentence. */
  answer: string;
  /** Four unique spans, one of which is `answer`. */
  options: string[];
  openEnded: false;
}

export interface OrderExercise extends ExerciseBase {
  kind: "order";
  /**
   * What a "piece" is. Clauses are the default because they test discourse
   * order, not word retrieval. Short single-clause examples fall back to
   * vocabulary tiles so beginners still get sentence-building practice.
   */
  granularity: "clause" | "word";
  /** Shuffled pieces for display. */
  fragments: string[];
  /** The same pieces in their original order. */
  solution: string[];
  /** Concatenating `solution` reproduces this string exactly. */
  answer: string;
  openEnded: false;
}

export interface TranslateExercise extends ExerciseBase {
  kind: "translate";
  /** The official example sentence, verbatim. */
  answer: string;
  openEnded: true;
}

export type Exercise = ClozeExercise | OrderExercise | TranslateExercise;

export interface GenerateOptions {
  band: HskBand;
  /** Restrict to these grammar points. They must belong to `band`. */
  grammarIds?: readonly string[];
  count: number;
  seed: number;
}

export interface GradeResult {
  correct: boolean;
  expected: string;
  feedback: string;
}

export interface BandCoverage {
  band: HskBand;
  /** Grammar points listed for the band. */
  grammarPoints: number;
  /** Grammar points with at least one example usable in a drill. */
  pointsWithUsableExamples: number;
  /** Every example in the band, including ones with no English gloss. */
  examples: number;
  /** Examples with `zh.length >= 4` and a non-empty English gloss. */
  usableExamples: number;
  /** The most exercises a set can contain: one per usable example. */
  maxExercises: number;
  /**
   * Examples that can support each kind. One example can support several
   * kinds, so these counts are not a partition of `usableExamples`.
   */
  capable: Record<ExerciseKind, number>;
}

const BAND_VALUES: readonly number[] = [1, 2, 3, 4, 5, 6, 7];
const MIN_EXAMPLE_CHARS = 4;
const ORDER_MIN_FRAGMENTS = 3;
const ORDER_MAX_FRAGMENTS = 12;
/** Word tiles stay short enough to read at a glance. */
const ORDER_MAX_WORD_TILES = 8;
const ORDER_MIN_MULTI_CHAR_TILES = 2;
/** Longest dictionary word considered when tiling a sentence. */
const MAX_WORD_LENGTH = 8;
/** Long sentences make an ordering task a memory test, not a grammar test. */
const ORDER_MAX_CHARS = 40;
const MAX_GENERATED = 200;
const BLANK = "＿＿";

const KIND_ORDER: readonly ExerciseKind[] = ["cloze", "order", "translate"];

function isBand(value: number): value is HskBand {
  return BAND_VALUES.includes(value);
}

// --- data ------------------------------------------------------------------

interface Corpus {
  points: GrammarPoint[];
  byBand: Map<HskBand, GrammarPoint[]>;
}

let corpusCache: Corpus | null = null;
let spanPoolCache: Map<HskBand, Span[]> | null = null;
let clozePlanCache: Map<string, ClozePlan | null> | null = null;

function loadCorpus(): Corpus {
  if (corpusCache) return corpusCache;

  // The generated pack is immutable between builds. This mirrors the loader in
  // `lib/content/load.ts` so tests and the app read exactly the same bytes.
  const file = path.join(process.cwd(), "content", "generated", "grammar.json");
  const points = JSON.parse(fs.readFileSync(file, "utf8")) as GrammarPoint[];

  const byBand = new Map<HskBand, GrammarPoint[]>();
  for (const point of points) {
    if (!isBand(point.band)) continue;
    const list = byBand.get(point.band) ?? [];
    list.push(point);
    byBand.set(point.band, list);
  }

  for (const list of byBand.values()) list.sort((a, b) => a.order - b.order);

  corpusCache = { points, byBand };
  return corpusCache;
}

function pointsForBand(band: HskBand): GrammarPoint[] {
  return loadCorpus().byBand.get(band) ?? [];
}

function hasHan(text: string): boolean {
  return /[\u3400-\u9fff]/.test(text);
}

/**
 * Whether an official example can carry an exercise.
 *
 * Exported so tests and the coverage report both read the rule from one place
 * instead of re-deriving it.
 */
export function isUsableExample(example: { zh: string; en: string | null }): boolean {
  return (
    typeof example.zh === "string" &&
    example.zh.length >= MIN_EXAMPLE_CHARS &&
    typeof example.en === "string" &&
    example.en.trim().length > 0 &&
    // `【】` marks an unfinished fill-in-the-blank, and `/` offers an
    // alternative inside the sentence. Both make a cloze leak its own answer.
    !/[【】]/.test(example.zh) &&
    !example.zh.includes("/")
  );
}

// --- deterministic randomness -------------------------------------------------

type Rng = () => number;

/** Mulberry32: small, fast, and identical across Node versions. */
export function makeRng(seed: number): Rng {
  let state = Number.isFinite(seed) ? Math.floor(seed) >>> 0 : 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const swap = out[i];
    out[i] = out[j];
    out[j] = swap;
  }
  return out;
}

// --- pattern elements ---------------------------------------------------------

/**
 * Grammar terminology that appears in `title`/`pattern` but is not literal
 * Chinese to look for in a sentence ("verb phrase", "measure word", ...).
 */
const META_TERMS = new Set([
  "动词",
  "名词",
  "形容词",
  "短语",
  "宾语",
  "主语",
  "数量",
  "补语",
  "助词",
  "语气",
  "副词",
  "代词",
  "方位",
  "量词",
  "介词",
  "连词",
  "词类",
  "语素",
  "能愿",
  "趋向",
  "结构",
  "格式",
  "句式",
  "句子",
  "成分",
  "谓词",
  "定语",
  "状语",
  "中心语",
  "前缀",
  "后缀",
  "重叠",
  "肯定",
  "否定",
  "疑问",
  "比较",
  "被动",
  "存现",
  "兼语",
  "连动",
  "双宾",
  "概数",
  "序数",
  "分数",
  "倍数",
  "时间",
  "处所",
  "方式",
  "程度",
  "范围",
  "频率",
  "关联",
  "承接",
  "转折",
  "因果",
  "条件",
  "假设",
  "让步",
  "并列",
  "选择",
  "递进",
  "目的",
  "表示",
]);

function isMetaToken(token: string): boolean {
  if (META_TERMS.has(token)) return true;
  if (/[……]/.test(token)) return true;
  if (token.length >= 2 && /(词|短语|句|语素|成分|结构|格式|句式)$/.test(token)) return true;
  return false;
}

function hanRuns(text: string | null | undefined): string[] {
  return text ? (text.match(/[\u3400-\u9fff]+/g) ?? []) : [];
}

interface ElementToken {
  text: string;
  /** A category/metalanguage term, tried only after literal tokens fail. */
  meta: boolean;
}

/**
 * Elements named by the point, pattern first. Meta terms are kept (flagged)
 * because a term such as 比较 can be either a category label or a literal
 * adverb in the example; the literal pass tries other tokens first.
 */
function elementTokens(point: GrammarPoint): ElementToken[] {
  const out: ElementToken[] = [];
  const seen = new Set<string>();
  for (const run of [...hanRuns(point.pattern), ...hanRuns(point.title)]) {
    if (run.length > 6) continue;
    if (/[……]/.test(run)) continue;
    if (seen.has(run)) continue;
    seen.add(run);
    out.push({ text: run, meta: isMetaToken(run) });
  }
  return out;
}

interface Target {
  text: string;
  start: number;
  end: number;
  /** True when the span is a named pattern element, not a fallback chunk. */
  fromElement: boolean;
}

// Characters that commonly start a new word or phrase. They are useful chunk
// boundaries when the pattern element itself cannot be located.
const BOUNDARY_CHARACTERS = new Set(
  [
    "的", "了", "着", "过", "吗", "呢", "吧", "啊", "呀", "嘛", "地", "得",
    "是", "在", "有", "就", "都", "也", "和", "与", "跟", "及", "或", "而",
    "但", "把", "被", "让", "给", "从", "向", "对", "为", "以", "于",
    "很", "太", "更", "最", "不", "没", "又", "再", "还", "才",
    "我", "你", "他", "她", "它", "这", "那", "个", "们", "谁", "什", "怎", "哪",
    "会", "能", "想", "要", "可", "应", "该", "必", "须",
  ].join(""),
);

const PUNCTUATION = new Set(
  "，。！？；：、,.!?;:（）()《》〈〉“”‘’\"'[]{}…—· \t\n\r".split(""),
);

interface Span {
  text: string;
  fromElement: boolean;
  sourceId: string;
  sourceIndex: number;
}

interface Chunk {
  text: string;
  start: number;
  end: number;
}

/** Han-only chunks, split at punctuation and high-frequency function words. */
function chunkSpans(zh: string): Chunk[] {
  const out: Chunk[] = [];
  let i = 0;
  while (i < zh.length) {
    while (i < zh.length && (PUNCTUATION.has(zh[i]) || BOUNDARY_CHARACTERS.has(zh[i]))) i += 1;
    if (i >= zh.length) break;

    const start = i;
    i += 1;
    while (i < zh.length && !PUNCTUATION.has(zh[i]) && !BOUNDARY_CHARACTERS.has(zh[i])) i += 1;
    const text = zh.slice(start, i);
    if (hasHan(text)) out.push({ text, start, end: i });
  }
  return out;
}

/** A word-boundary chunk, used when no named pattern element is present. */
function fallbackTarget(zh: string): Target | null {
  const chunks = chunkSpans(zh);

  // Only whole chunks are fair blanks. Slicing the first two characters out of
  // a six-character run can cut through a word boundary (来中 from 来中国).
  for (const length of [2, 3, 4]) {
    const found = chunks.find((chunk) => chunk.text.length === length);
    if (found) {
      return { text: found.text, start: found.start, end: found.end, fromElement: false };
    }
  }

  return null;
}

function locateTarget(point: GrammarPoint, zh: string): Target | null {
  const tokens = elementTokens(point);

  // Literal tokens first; category labels such as 比较 only after them, so a
  // title that uses 比较 as a grammar term cannot beat a literal 比较 in the
  // sentence by accident.
  for (const meta of [false, true]) {
    for (const token of tokens) {
      if (token.meta !== meta) continue;

      const at = zh.indexOf(token.text);
      if (at < 0) continue;

      // A single content character is usually half of a word (何 in 何时, 头 in
      // 石头). Widen it to a two-character chunk so the blank is answerable.
      if (token.text.length === 1 && charClass(token.text) === "content") {
        const expanded = expandContentToken(zh, at, token.text);
        if (expanded) return expanded;
      }

      return { text: token.text, start: at, end: at + token.text.length, fromElement: true };
    }
  }

  return fallbackTarget(zh);
}

const SUFFIX_TOKENS = new Set("边面头子儿者性化度观鬼界然坛制".split(""));

function expandContentToken(zh: string, at: number, token: string): Target | null {
  const chunk = chunkSpans(zh).find((entry) => entry.start <= at && at < entry.end);
  if (!chunk) return null;

  // 何 is a bound interrogative: widen 何 to 何时 / 何人.
  if (token === "何") {
    if (at + 1 < chunk.end) {
      const text = zh.slice(at, at + 2);
      if (hasHan(text)) return { text, start: at, end: at + 2, fromElement: true };
    }
    return null;
  }

  // Other single content characters are only widened when they are a known
  // suffix and the chunk gives us a real word (后边, 石头, 价值观).
  if (!SUFFIX_TOKENS.has(token)) return null;

  let start = at;
  if (chunk.end === at + 1) {
    if (chunk.text.length >= 2 && chunk.text.length <= 3) start = chunk.start;
    else if (at - 1 >= chunk.start) start = at - 1;
  } else if (at - 1 >= chunk.start) {
    start = at - 1;
  }

  const text = zh.slice(start, at + 1);
  if (!hasHan(text) || text.length < 2) return null;
  return { text, start, end: at + 1, fromElement: true };
}

// --- character shape -----------------------------------------------------------

const DE_PARTICLES = new Set(["的", "得", "地"]);
const ASPECT_PARTICLES = new Set(["了", "着", "过"]);
const FINAL_PARTICLES = new Set(["吗", "呢", "吧", "啊", "呀", "嘛"]);
const PRONOUN_CHARS = new Set("我你他她它们这那谁什怎哪".split(""));
const NUMERAL_CHARS = new Set("一二三四五六七八九十百千万亿几两零".split(""));
const AFFIX_CHARS = new Set("小阿初非超反亲第".split(""));
const ADVERB_CHARS = new Set("还再也就都才很太更最不没又已正".split(""));
const FUNCTION_CHARS = new Set("和与跟及或而但且并把被让给从向对为以于在是有".split(""));
const MODAL_CHARS = new Set("会能想要可应该必须".split(""));
const MEASURE_CHARS = new Set("个只条件张本册朵届颗匹行架群支根批束副集周".split(""));
const DIRECTION_CHARS = new Set("上下里外前后中内间旁".split(""));

/** A deliberately rough, deterministic "part of speech" for shape matching. */
function charClass(char: string): string {
  if (DE_PARTICLES.has(char)) return "de-particle";
  if (ASPECT_PARTICLES.has(char)) return "aspect-particle";
  if (FINAL_PARTICLES.has(char)) return "final-particle";
  if (PRONOUN_CHARS.has(char)) return "pronoun";
  if (NUMERAL_CHARS.has(char)) return "numeral";
  if (AFFIX_CHARS.has(char)) return "affix";
  if (ADVERB_CHARS.has(char)) return "adverb";
  if (MODAL_CHARS.has(char)) return "modal";
  if (MEASURE_CHARS.has(char)) return "measure";
  if (DIRECTION_CHARS.has(char)) return "direction";
  if (FUNCTION_CHARS.has(char)) return "function";
  return "content";
}

/** Collapse the three particle classes for fallback matching. */
function charFamily(char: string): string {
  const cls = charClass(char);
  return cls.endsWith("-particle") ? "particle" : cls;
}

function firstChar(text: string): string {
  return text.slice(0, 1);
}

function lastChar(text: string): string {
  return text.slice(-1);
}

// --- distractor pool -----------------------------------------------------------

function buildSpanPool(points: GrammarPoint[]): Span[] {
  const byText = new Map<string, Span>();

  // Chunks that begin with a suffix-only character are artefacts of splitting,
  // not words ("么样" from 什么, "些人" from 一些). They are never good options.
  const BAD_CHUNK_STARTS = new Set("么些们儿者性化度".split(""));

  const add = (span: Span) => {
    if (span.text.length < 1 || span.text.length > 6) return;
    if (!hasHan(span.text)) return;
    if (!span.fromElement && BAD_CHUNK_STARTS.has(firstChar(span.text))) return;
    const existing = byText.get(span.text);
    if (!existing) {
      byText.set(span.text, span);
      return;
    }
    if (span.fromElement && !existing.fromElement) {
      byText.set(span.text, { ...existing, fromElement: true });
    }
  };

  // Element spans first so a token keeps its "named pattern" status.
  for (const point of points) {
    point.examples.forEach((example, index) => {
      if (!example.zh) return;
      const target = locateTarget(point, example.zh);
      if (target?.fromElement) {
        add({ text: target.text, fromElement: true, sourceId: point.id, sourceIndex: index });
      }
    });
  }

  for (const point of points) {
    point.examples.forEach((example, index) => {
      if (!example.zh) return;
      for (const chunk of chunkSpans(example.zh)) {
        add({ text: chunk.text, fromElement: false, sourceId: point.id, sourceIndex: index });
      }
    });
  }

  return [...byText.values()];
}

function spanPool(band: HskBand): Span[] {
  if (!spanPoolCache) spanPoolCache = new Map();
  const cached = spanPoolCache.get(band);
  if (cached) return cached;
  const pool = buildSpanPool(pointsForBand(band));
  spanPoolCache.set(band, pool);
  return pool;
}

// --- cloze -------------------------------------------------------------------

interface ClozePlan {
  answer: string;
  start: number;
  end: number;
  text: string;
  distractors: string[];
}

function spanScore(answer: string, span: Span, answerFromElement: boolean): number {
  let score = 0;
  // Named pattern elements are the most believable alternatives to a blanked
  // pattern element (第 for 小, 下 for 上, 得/地 for 的).
  if (answerFromElement && span.fromElement) score += 6;
  // Same length is the baseline for a fair cloze. All candidates already match.
  score += 8;
  if (lastChar(span.text) === lastChar(answer)) score += 4;
  if (charClass(firstChar(span.text)) === charClass(firstChar(answer))) score += 3;
  if (charClass(lastChar(span.text)) === charClass(lastChar(answer))) score += 2;
  if (charFamily(firstChar(span.text)) === charFamily(firstChar(answer))) score += 2;
  if (answer.length >= 2) {
    // Long candidates stuffed with function words read like garbage.
    let functions = 0;
    for (const char of span.text) if (FUNCTION_CHARS.has(char)) functions += 1;
    score -= functions * 2;
  }
  return score;
}

function compareSpans(a: Span, b: Span, answer: string, answerFromElement: boolean): number {
  const byScore = spanScore(answer, b, answerFromElement) - spanScore(answer, a, answerFromElement);
  if (byScore !== 0) return byScore;
  if (a.text !== b.text) return a.text < b.text ? -1 : 1;
  if (a.sourceId !== b.sourceId) return a.sourceId < b.sourceId ? -1 : 1;
  return a.sourceIndex - b.sourceIndex;
}

/**
 * Slash alternatives in a pattern are taught as interchangeable, so offering
 * one as a "wrong" option would be dishonest. "Subject + 还/也 + Verb" means
 * 也 is not a distractor for a blank whose answer is 还.
 */
function patternAlternatives(pattern: string | null | undefined, answer: string): Set<string> {
  const banned = new Set<string>();
  if (!pattern) return banned;
  const segments = pattern.split(/[\/／]/);
  for (let i = 0; i + 1 < segments.length; i += 1) {
    const left = hanRuns(segments[i]);
    const right = hanRuns(segments[i + 1]);
    const leftToken = left.length > 0 ? left[left.length - 1] : "";
    const rightToken = right.length > 0 ? right[0] : "";
    if (!leftToken || !rightToken) continue;
    if (leftToken === answer) banned.add(rightToken);
    if (rightToken === answer) banned.add(leftToken);
  }
  return banned;
}

function buildClozePlan(
  point: GrammarPoint,
  exampleIndex: number,
  pool: Span[],
): ClozePlan | null {
  const example = point.examples[exampleIndex];
  if (!isUsableExample(example)) return null;

  const target = locateTarget(point, example.zh);
  if (!target || target.text.length === 0) return null;

  const answer = target.text;
  const banned = patternAlternatives(point.pattern, answer);
  const sameLength = pool.filter(
    (span) =>
      span.text.length === answer.length &&
      span.text !== answer &&
      !banned.has(span.text) &&
      // If the span also occurs in this sentence, choosing it is defensible.
      !example.zh.includes(span.text),
  );

  // Prefer the same broad shape: same opening class, same closing class, or the
  // same suffix. Fall back to length alone when the band is too small.
  const answerFirst = firstChar(answer);
  const answerLast = lastChar(answer);
  const family = sameLength.filter(
    (span) =>
      charFamily(firstChar(span.text)) === charFamily(answerFirst) ||
      charFamily(lastChar(span.text)) === charFamily(answerLast) ||
      lastChar(span.text) === answerLast,
  );
  const shaped = family.length >= 3 ? family : sameLength;

  // A one-character blank becomes a lottery unless the alternatives are other
  // named elements with the same shape (第 for 小, 上 for 下, 朵 for 册).
  // Slash alternatives of the answer are removed before this point.
  const elementOnly =
    answer.length === 1 && target.fromElement && family.length >= 3
      ? family.filter((span) => span.fromElement)
      : [];
  const candidates = elementOnly.length >= 3 ? elementOnly : shaped;
  if (candidates.length < 3) return null;

  candidates.sort((a, b) => compareSpans(a, b, answer, target.fromElement));

  const distractorSet = new Set<string>([answer]);
  const distractors: string[] = [];
  for (const candidate of candidates) {
    if (distractorSet.has(candidate.text)) continue;
    distractorSet.add(candidate.text);
    distractors.push(candidate.text);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;

  return {
    answer,
    start: target.start,
    end: target.end,
    text: `${example.zh.slice(0, target.start)}${BLANK}${example.zh.slice(target.end)}`,
    distractors,
  };
}

function cachedClozePlan(
  band: HskBand,
  point: GrammarPoint,
  exampleIndex: number,
  pool: Span[],
): ClozePlan | null {
  if (!clozePlanCache) clozePlanCache = new Map();
  const key = `${band}|${point.id}|${exampleIndex}`;
  if (clozePlanCache.has(key)) return clozePlanCache.get(key) ?? null;
  const plan = buildClozePlan(point, exampleIndex, pool);
  clozePlanCache.set(key, plan);
  return plan;
}

// --- ordering ----------------------------------------------------------------

const CLAUSE_CONJUNCTIONS = [
  "但是",
  "可是",
  "不过",
  "然而",
  "因为",
  "所以",
  "因此",
  "于是",
  "然后",
  "接着",
  "而且",
  "并且",
  "虽然",
  "尽管",
  "如果",
  "要是",
  "只要",
  "只有",
  "除了",
  "无论",
  "不管",
  "即使",
  "哪怕",
  "由于",
  "以便",
  "不但",
  "不仅",
  "而是",
  "或者",
  "还是",
  "同时",
  "另外",
  "此外",
  "其实",
  "当然",
  "否则",
  "与其",
  "不如",
  "既然",
  "除非",
  "一旦",
  "要么",
  "宁可",
  "宁愿",
  "免得",
  "省得",
  "既",
  "但",
  "而",
  "却",
].sort((a, b) => b.length - a.length);

// Enumeration commas are deliberately excluded: ordering the items of a list is
// not a word-order task, even when the corpus uses a list as its example.
const CLAUSE_PUNCTUATION = new Set("，。！？；：,.!?;:".split(""));

/**
 * Split into contiguous fragments. The concatenation of the fragments is the
 * original sentence, character for character; punctuation stays with the
 * clause it closes. Common conjunctions start a new fragment.
 */
export function splitFragments(zh: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;

  while (i < zh.length) {
    const char = zh[i];

    if (CLAUSE_PUNCTUATION.has(char)) {
      const fragment = zh.slice(start, i + 1);
      if (fragment.length > 0) out.push(fragment);
      i += 1;
      start = i;
      continue;
    }

    if (i > start) {
      const conjunction = CLAUSE_CONJUNCTIONS.find((candidate) => zh.startsWith(candidate, i));
      if (conjunction) {
        const fragment = zh.slice(start, i);
        if (fragment.length > 0) out.push(fragment);
        start = i;
      }
    }

    i += 1;
  }

  if (start < zh.length) {
    const fragment = zh.slice(start);
    if (fragment.length > 0) out.push(fragment);
  }

  return out;
}

interface OrderPlan {
  solution: string[];
  granularity: "clause" | "word";
}

let dictionaryCache: Map<HskBand, Set<string>> | null = null;
let bandCharacterCache: Map<HskBand, Set<string>> | null = null;
let maxDictionaryWord = 0;

/**
 * Cumulative vocabulary up to and including `band`. Read straight from the
 * generated pack, like the grammar corpus, so tests and the app agree.
 */
function bandDictionary(band: HskBand): Set<string> {
  if (!dictionaryCache) {
    const file = path.join(process.cwd(), "content", "generated", "words.json");
    const words = JSON.parse(fs.readFileSync(file, "utf8")) as Array<{
      hanzi: string;
      band: number;
      chars?: string[];
    }>;
    const cache = new Map<HskBand, Set<string>>();
    const charCache = new Map<HskBand, Set<string>>();
    for (const candidate of BAND_VALUES) {
      if (!isBand(candidate)) continue;
      const set = new Set<string>();
      const chars = new Set<string>();
      for (const word of words) {
        if (word.band > candidate) continue;
        set.add(word.hanzi);
        for (const char of word.chars ?? [...word.hanzi]) chars.add(char);
      }
      cache.set(candidate, set);
      charCache.set(candidate, chars);
    }
    dictionaryCache = cache;
    bandCharacterCache = charCache;
    maxDictionaryWord = Math.min(
      MAX_WORD_LENGTH,
      words.reduce((longest, word) => Math.max(longest, [...word.hanzi].length), 1),
    );
  }
  return dictionaryCache.get(band) ?? new Set<string>();
}

/** Characters the learner has met by `band`, even if never as a one-char word. */
function bandCharacters(band: HskBand): Set<string> {
  bandDictionary(band);
  return bandCharacterCache?.get(band) ?? new Set<string>();
}

/**
 * Greedy longest-match segmentation. Greedy is the right call here: it keeps
 * known words whole (学习 stays one tile, not 学 + 习), and every character is
 * still consumed, so the tiles always concatenate back to the sentence.
 */
function tileRun(run: string, dictionary: Set<string>): string[] {
  const chars = [...run];
  const out: string[] = [];
  let i = 0;

  while (i < chars.length) {
    let take = 1;
    const ceiling = Math.min(maxDictionaryWord, chars.length - i);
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
 * Split a sentence into Han runs, keeping punctuation attached to the run it
 * follows. Leading punctuation is rejected by returning an empty list: there is
 * no correct place for it once the runs are shuffled.
 */
function runsWithPunctuation(zh: string): Array<{ run: string; tail: string }> {
  const out: Array<{ run: string; tail: string }> = [];
  let run = "";

  for (const char of [...zh]) {
    if (/[\p{P}\p{S}]/u.test(char)) {
      if (run.length > 0) {
        out.push({ run, tail: "" });
        run = "";
      }
      if (out.length === 0) return [];
      out[out.length - 1].tail += char;
      continue;
    }
    run += char;
  }

  if (run.length > 0) out.push({ run, tail: "" });
  return out;
}

function stripPunctuation(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]/gu, "");
}

function hasTwoHan(text: string): boolean {
  const han = text.replace(/[\s\p{P}\p{S}]/gu, "");
  return [...han].length >= 2;
}

function wordTiles(zh: string, dictionary: Set<string>): string[] | null {
  const runs = runsWithPunctuation(zh);
  if (runs.length === 0) return null;

  const tiles: string[] = [];
  for (const { run, tail } of runs) {
    const pieces = tileRun(run, dictionary);
    if (pieces.length === 0) return null;
    pieces[pieces.length - 1] += tail;
    tiles.push(...pieces);
  }

  return tiles;
}

function wordOrderPlan(zh: string, band: HskBand): OrderPlan | null {
  // An enumeration separated by 、 is a list, not a sentence to rebuild, and a
  // sentence that opens with punctuation cannot be tiled without reordering it.
  if (/[、]/.test(zh)) return null;
  if (/^[\p{P}\p{S}]/u.test(zh)) return null;

  const solution = wordTiles(zh, bandDictionary(band));
  if (!solution) return null;
  if (solution.length < ORDER_MIN_FRAGMENTS) return null;
  if (solution.length > ORDER_MAX_WORD_TILES) return null;
  if (!solution.every(hasHan)) return null;
  if (new Set(solution).size < 2) return null;

  // Never show a character the learner has not met. A tile is either a known
  // word or a single known character.
  const knownWords = bandDictionary(band);
  const knownChars = bandCharacters(band);
  for (const tile of solution) {
    const bare = stripPunctuation(tile);
    if (bare.length === 0) return null;
    if (!knownWords.has(bare) && !(bare.length === 1 && knownChars.has(bare))) {
      return null;
    }
  }

  // Character-by-character scramble is not a grammar task: require real words.
  const multiChar = solution.filter((tile) => hasTwoHan(tile)).length;
  if (multiChar < ORDER_MIN_MULTI_CHAR_TILES) return null;

  return { solution, granularity: "word" };
}

function orderPlan(zh: string, band: HskBand): OrderPlan | null {
  if (zh.length > ORDER_MAX_CHARS) return null;

  const clauses = splitFragments(zh);
  if (
    clauses.length >= ORDER_MIN_FRAGMENTS &&
    clauses.length <= ORDER_MAX_FRAGMENTS &&
    clauses.every(hasHan) &&
    new Set(clauses).size >= 2
  ) {
    return { solution: clauses, granularity: "clause" };
  }

  return wordOrderPlan(zh, band);
}

function shuffleFragments(solution: readonly string[], rng: Rng): string[] {
  const out = shuffle(solution, rng);
  if (out.length > 1 && out.every((fragment, index) => fragment === solution[index])) {
    // Never hand the learner the correct order by accident.
    const first = out.shift();
    if (first !== undefined) out.push(first);
  }
  return out;
}

// --- generation --------------------------------------------------------------

function clampCount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_GENERATED, Math.max(0, Math.floor(value)));
}

function baseExercise(
  point: GrammarPoint,
  exampleIndex: number,
  kind: ExerciseKind,
): ExerciseBase {
  const example = point.examples[exampleIndex];
  return {
    id: `${point.id}:e${String(exampleIndex).padStart(2, "0")}:${kind}`,
    kind,
    grammarId: point.id,
    grammarTitle: point.title,
    grammarPattern: point.pattern ?? null,
    band: point.band as HskBand,
    exampleIndex,
    exampleZh: example.zh,
    prompt: example.en ?? "",
    explanation: point.explanation ?? null,
    explanationSource: point.explanationSource,
    trap: point.trap ?? null,
    openEnded: kind === "translate",
  };
}

function chooseKind(
  capabilities: Record<ExerciseKind, boolean>,
  counts: Record<ExerciseKind, number>,
  rotation: number,
): ExerciseKind | null {
  const rotated = KIND_ORDER.map((_, index) => KIND_ORDER[(index + rotation) % KIND_ORDER.length]);
  let best: ExerciseKind | null = null;
  for (const kind of rotated) {
    if (!capabilities[kind]) continue;
    if (best === null || counts[kind] < counts[best]) best = kind;
  }
  return best;
}

/**
 * Build a set spread across the requested grammar points.
 *
 * Examples are consumed round-robin by grammar point so a single rich point
 * cannot fill the whole set. Each official example contributes at most one
 * exercise. If the band has fewer usable examples than `count`, the set is
 * shorter; it is never padded.
 */
export function generateExercises(options: GenerateOptions): Exercise[] {
  if (!isBand(options.band)) return [];
  const band = options.band;
  const wanted = clampCount(options.count);
  if (wanted === 0) return [];

  const requestedIds = options.grammarIds ? new Set(options.grammarIds) : null;
  const points = pointsForBand(band).filter((point) => !requestedIds || requestedIds.has(point.id));

  const rng = makeRng(options.seed);
  const pool = spanPool(band);

  const buckets = shuffle(points, rng)
    .map((point) => ({
      point,
      examples: point.examples
        .map((example, index) => ({ example, index }))
        .filter(({ example }) => isUsableExample(example)),
    }))
    .filter((bucket) => bucket.examples.length > 0);

  if (buckets.length === 0) return [];

  // Round-robin so every requested point gets a turn before any point repeats.
  const usedExamples = new Set<string>();
  const keyOf = (point: GrammarPoint, index: number) => `${point.id}:${index}`;
  const nextFromBucket = (bucket: (typeof buckets)[number]) => {
    for (const item of bucket.examples) {
      if (!usedExamples.has(keyOf(bucket.point, item.index))) return item;
    }
    return null;
  };

  const picks: Array<{ point: GrammarPoint; index: number; forcedKind?: ExerciseKind }> = [];

  // If the band can order clauses at all, guarantee one ordering item in a real
  // set so the three kinds are exercised rather than left to luck. The round
  // robin below then starts *after* that bucket: starting from the top gave the
  // forced bucket a second turn inside the same round, so a 20-item set covered
  // 19 points instead of 20.
  let roundRobinFrom = 0;
  if (wanted >= 5) {
    for (const [position, bucket] of buckets.entries()) {
      const ordering = bucket.examples.find(({ example }) => orderPlan(example.zh, band) !== null);
      if (!ordering) continue;
      usedExamples.add(keyOf(bucket.point, ordering.index));
      picks.push({ point: bucket.point, index: ordering.index, forcedKind: "order" });
      roundRobinFrom = position + 1;
      break;
    }
  }
  const roundRobin = [...buckets.slice(roundRobinFrom), ...buckets.slice(0, roundRobinFrom)];

  let progress = true;
  while (picks.length < wanted && progress) {
    progress = false;
    for (const bucket of roundRobin) {
      if (picks.length >= wanted) break;
      const next = nextFromBucket(bucket);
      if (!next) continue;
      usedExamples.add(keyOf(bucket.point, next.index));
      picks.push({ point: bucket.point, index: next.index });
      progress = true;
    }
  }

  const rotation = Math.floor(rng() * KIND_ORDER.length);
  const kindCounts: Record<ExerciseKind, number> = { cloze: 0, order: 0, translate: 0 };
  const exercises: Exercise[] = [];

  for (const pick of picks) {
    const { point, index } = pick;
    const example = point.examples[index];
    const cloze = cachedClozePlan(band, point, index, pool);
    const ordering = orderPlan(example.zh, band);
    const capabilities: Record<ExerciseKind, boolean> = {
      cloze: cloze !== null,
      order: ordering !== null,
      translate: true,
    };

    const kind =
      pick.forcedKind && capabilities[pick.forcedKind]
        ? pick.forcedKind
        : chooseKind(capabilities, kindCounts, rotation);
    if (!kind) continue;
    kindCounts[kind] += 1;

    if (kind === "cloze") {
      if (!cloze) continue;
      const exercise: ClozeExercise = {
        ...baseExercise(point, index, "cloze"),
        kind: "cloze",
        text: cloze.text,
        answer: cloze.answer,
        options: shuffle([cloze.answer, ...cloze.distractors], rng),
        openEnded: false,
      };
      exercises.push(exercise);
      continue;
    }

    if (kind === "order") {
      if (!ordering) continue;
      const exercise: OrderExercise = {
        ...baseExercise(point, index, "order"),
        kind: "order",
        granularity: ordering.granularity,
        fragments: shuffleFragments(ordering.solution, rng),
        solution: ordering.solution,
        answer: example.zh,
        openEnded: false,
      };
      exercises.push(exercise);
      continue;
    }

    const exercise: TranslateExercise = {
      ...baseExercise(point, index, "translate"),
      kind: "translate",
      answer: example.zh,
      openEnded: true,
    };
    exercises.push(exercise);
  }

  return shuffle(exercises, rng);
}

// --- coverage ----------------------------------------------------------------

export function exampleCoverage(band: HskBand): BandCoverage {
  const points = pointsForBand(band);
  const pool = spanPool(band);
  const capable: Record<ExerciseKind, number> = { cloze: 0, order: 0, translate: 0 };
  let examples = 0;
  let usableExamples = 0;
  let pointsWithUsableExamples = 0;

  for (const point of points) {
    let pointUsable = 0;
    point.examples.forEach((example, index) => {
      examples += 1;
      if (!isUsableExample(example)) return;
      usableExamples += 1;
      pointUsable += 1;
      capable.translate += 1;
      if (orderPlan(example.zh, band)) capable.order += 1;
      if (cachedClozePlan(band, point, index, pool)) capable.cloze += 1;
    });
    if (pointUsable > 0) pointsWithUsableExamples += 1;
  }

  return {
    band,
    grammarPoints: points.length,
    pointsWithUsableExamples,
    examples,
    usableExamples,
    maxExercises: usableExamples,
    capable,
  };
}

// --- grading -----------------------------------------------------------------

/** Punctuation- and whitespace-insensitive comparison; characters are exact. */
export function normalizeResponse(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, "");
}

function describeExplanation(exercise: Exercise): string {
  if (!exercise.explanation) {
    return exercise.explanationSource === "auto-drafted"
      ? "No explanation is recorded for this point yet (auto-drafted; needs review)."
      : "No explanation is recorded for this point yet.";
  }
  if (exercise.explanationSource === "auto-drafted") {
    return `"${exercise.explanation}" (auto-drafted; needs review)`;
  }
  return `"${exercise.explanation}"`;
}

/**
 * Grade a response.
 *
 * Never throws: a missing, empty or nonsense response is simply incorrect. The
 * feedback always names the grammar point and quotes its explanation, and says
 * when that explanation is an auto-drafted draft rather than official text.
 */
export function gradeExercise(
  exercise: Exercise,
  response: string | null | undefined,
): GradeResult {
  const raw = typeof response === "string" ? response : "";
  const given = normalizeResponse(raw);
  const correct = given.length > 0 && given === normalizeResponse(exercise.answer);

  const verdict = correct ? "Correct." : given.length === 0 ? "No answer given." : "Not quite.";
  const point = `Grammar point ${exercise.grammarId} (${exercise.grammarTitle})`;
  const pattern = exercise.grammarPattern ? ` Pattern: ${exercise.grammarPattern}.` : "";

  return {
    correct,
    expected: exercise.answer,
    feedback: `${verdict} ${point}.${pattern} ${describeExplanation(exercise)}`,
  };
}
