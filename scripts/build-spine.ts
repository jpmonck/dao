/**
 * Build the HSK spine.
 *
 * Deterministic, offline, and re-runnable. Inputs are vendored under
 * `content/vendor`; outputs are written to `content/generated`.
 *
 *   pnpm content:build
 *
 * Nothing here talks to the network, so the same inputs always produce the
 * same packs and CI can diff them.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BAND_SIZES,
  BAND_TARGET_MINUTES,
  BAND_UNIT_SIZE,
  CONTENT_SOURCES,
  HSK_BANDS,
  type CharacterEntry,
  type GrammarPoint,
  type HskBand,
  type SpineManifest,
  type Task,
  type Topic,
  type Unit,
  type Word,
} from "../content/schema";
import { pinyin as hanziPinyin } from "pinyin-pro";

import { analyzeSyllable, splitSyllables, toneSequence, toNumeric } from "../lib/content/pinyin";
import { BAND1_SYLLABUS } from "../lib/content/syllabus-band1";
import { BAND2_SYLLABUS } from "../lib/content/syllabus-band2";
import { BAND3_SYLLABUS } from "../lib/content/syllabus-band3";
import { BAND4_SYLLABUS } from "../lib/content/syllabus-band4";
import { BAND5_SYLLABUS } from "../lib/content/syllabus-band5";
import { BAND6_SYLLABUS } from "../lib/content/syllabus-band6";
import { BAND7_SYLLABUS } from "../lib/content/syllabus-band7";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = path.join(ROOT, "content", "vendor");
const OUT = path.join(ROOT, "content", "generated");

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function readCsv(file: string): Record<string, string>[] {
  const text = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const [header, ...body] = rows;
  if (!header) return [];
  return body
    .filter((r) => r.length > 1 || (r[0] ?? "").trim() !== "")
    .map((r) => {
      const obj: Record<string, string> = {};
      header.forEach((h, idx) => {
        obj[h.replace(/^\uFEFF/, "")] = (r[idx] ?? "").trim();
      });
      return obj;
    });
}

// ---------------------------------------------------------------------------
// Level parsing
// ---------------------------------------------------------------------------

const CN_LEVEL: Record<string, number[]> = {
  一级: [1],
  二级: [2],
  三级: [3],
  四级: [4],
  五级: [5],
  六级: [6],
  "七-九级": [7, 8, 9],
};

/**
 * The 2025 syllabus re-lists some words at a second band, e.g. 四级（五级）.
 * The first listed band is where the word is introduced.
 */
function parseLevels(raw: string): number[] {
  const levels: number[] = [];
  const matches = raw.match(/[一二三四五六七]-?[一二三四五六七八九]?级/g) ?? [];
  for (const m of matches) {
    const base = m.split("（")[0].replace(/级$/, "级");
    const direct = CN_LEVEL[base];
    if (direct) {
      levels.push(...direct);
      continue;
    }
    const single = CN_LEVEL[`${base}`];
    if (single) levels.push(...single);
  }
  if (levels.length === 0) {
    const single = CN_LEVEL[raw];
    if (single) levels.push(...single);
  }
  return Array.from(new Set(levels)).sort((a, b) => a - b);
}

/** Map a display level 1-9 to a build band 1-7. */
function toBand(level: number): HskBand {
  if (level <= 6) return level as HskBand;
  return 7;
}

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

/**
 * Order English senses so the useful one comes first.
 *
 * The source dictionaries list "surname Na" before "that" for 那, which is
 * technically true and pedagogically useless. Surname/name readings are demoted
 * to the end (and dropped when a real sense exists), because a learner meeting
 * 那 in unit 10 needs "that", not a family name.
 */
const LOW_PRIORITY_SENSE =
  /^(surname|family name|variant of|old variant of|erhua variant of|used in|used for (?=[\u4e00-\u9fff])|see (?=[\u4e00-\u9fff])|abbr\. for|see also|also written|literary|archaic|classical|\(literary\)|\(archaic\)|\(classical\))/i;

/**
 * CC-CEDICT writes reference notation the card should never print.
 *
 * A learner on the vocabulary page or a flashcard needs an English sense, not
 * classifier codes ("CL:張|张[zhang1],包[bao1]"), pronunciation notes
 * ("Taiwan pr. [gong4yang4]"), traditional/simplified pairs
 * ("動車組|动车组") or bracketed numeric pinyin
 * ("地支[di4 zhi1]"). They are dictionary internals, and one of them — the only
 * sense of 体检 was "abbr. for 体格检查" — tells a beginner nothing at all.
 *
 * The gloss is cleaned before ranking and deduping, so a sense that was only
 * notation is dropped rather than left as an empty string.
 */
const PRON_NOTE =
  /\b(?:Taiwan|also|commonly|colloquial|Beijing|old|coll\.)\s+pr\.?\s*\[[^\]]*\](?:\s+for\b[^()]*)?/gi;

function cleanMeaning(raw: string): string {
  let meaning = raw.trim();
  if (meaning.length === 0) return "";
  // A classifier line is not a meaning. The app has no classifier field yet.
  if (/^CL:/i.test(meaning)) return "";
  // A sense that is only a pronunciation note ("Taiwan pr. [zhāo jí]") is not
  // a sense. "(coll.) also pr. [rè tēng tēng]" is the same note with a label.
  if (/^(?:\([^()]*\)\s*)?(?:[A-Za-z.]+\s+)?pr\.?\s*\[[^\]]*\](?:\s+for\b.*)?$/i.test(meaning)) {
    return "";
  }
  // Inline pronunciation notes sit in brackets, with or without a parenthetical
  // wrapper: "(Taiwan pr. [ya1zhou2])", "(in this sense, commonly pr. [zhèi],
  // esp. in Beijing)". The parenthetical goes with them.
  meaning = meaning.replace(/\([^()]*\bpr\.\s*\[[^\]]*\][^()]*\)/gi, "");
  meaning = meaning.replace(PRON_NOTE, "");
  // Traditional|simplified pairs keep the simplified form the app teaches.
  meaning = meaning.replace(/([\u4e00-\u9fff]+)\|([\u4e00-\u9fff]+)/g, "$2");
  // Bracketed pinyin for Hanzi quoted inside a gloss: 地支[di4 zhi1].
  meaning = meaning.replace(
    /\s*\[[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ0-9]+(?:\s+[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ0-9]+)*\]/gi,
    "",
  );
  // "(abbr. for X)" is a pointer, not part of the sense, once X is readable.
  meaning = meaning.replace(/\s*\(abbr\. for [^()]*\)/gi, "");
  return meaning.replace(/\s{2,}/g, " ").replace(/\s+([,;:!?])/g, "$1").trim();
}

/**
 * Glosses that are true but not what a learner needs first: place names,
 * dynasty names, brands, people and constellations. 周 is the dynasty in one
 * dictionary entry and "week" in another; 成功 is a town in Taiwan before it is
 * "to succeed". A learner meets the common word first, always.
 */
const PROPER_NOUN_SENSE = new RegExp(
  [
    // Administrative geography: "X county in Y", "X District of Y".
    String.raw`\b(township|county|district|prefecture|province|municipality|city|town|autonomous region)\b[^;]{0,40}\b(in|of)\b`,
    String.raw`\b(in|of)\b[^;]{0,40}\b(township|county|district|prefecture|province|municipality|city|town)\b`,
    // Historical polities and rulers.
    String.raw`\b(dynasty|kingdom|khanate|emperor|reign|BC|AD)\b`,
    // Brands, companies, media and apps.
    String.raw`\b(Benz|Volkswagen|Hyundai|Lenovo|Geely|Toutiao|Toyota|Honda|Samsung|Apple|Microsoft|Google|LINE)\b`,
    String.raw`\b(automobile manufacturer|car make|news magazine|brand name|messaging app)\b`,
    // People: "Sun Tzu ... (c. 500 BC)", "Zhang Yang (1967-), film director".
    String.raw`\b\d{3,4}\s*[-–]\s*\d{3,4}\b`,
    String.raw`\b(film director|also known as|personal name|Japanese surname)\b`,
    // Constellations and star signs.
    String.raw`\b(constellation|star sign)\b`,
    // Ethnic groups and languages named after a people.
    String.raw`\bethnic group\b`,
  ].join("|"),
  "i",
);

function isUsefulMeaning(meaning: string): boolean {
  return !LOW_PRIORITY_SENSE.test(meaning) && !PROPER_NOUN_SENSE.test(meaning);
}

function rankMeanings(meanings: string[]): string[] {
  // The two gloss sources overlap on a handful of words (瑰宝 lists "gem"
  // twice), and the merge keeps first occurrences; dedupe here so the card
  // never prints the same sense twice.
  const cleaned = [...new Set(meanings.map(cleanMeaning).filter(Boolean))];
  if (cleaned.length <= 1) return cleaned;
  const good = cleaned.filter(isUsefulMeaning);
  const rest = cleaned.filter((m) => !isUsefulMeaning(m));
  // Keep at most one demoted sense, and only when nothing better exists.
  return good.length > 0 ? good : rest.slice(0, 1);
}

/**
 * Pick the reading that matches the syllabus.
 *
 * A single hanzi often has several readings, each with its own meanings, and
 * the surname reading usually comes first (那 -> "surname Na" before "that").
 * Matching on numeric pinyin is the only reliable way to get the right sense.
 */
interface WordForm {
  traditional?: string;
  transcriptions?: { numeric?: string };
  meanings?: string[];
}

function pickForm(
  meta: CompleteEntry | undefined,
  pinyin: string,
  hanzi: string,
): WordForm | undefined {
  const forms = meta?.forms as WordForm[] | undefined;
  if (!forms || forms.length === 0) return undefined;

  const target = pinyin ? toNumeric(pinyin).toLowerCase() : "";
  const matching = target
    ? forms.filter((f) => (f.transcriptions?.numeric ?? "").toLowerCase() === target)
    : [];

  const pool: WordForm[] = matching.length > 0 ? matching : forms;
  // Prefer a reading with real content over a surname-only or place-name-only
  // reading. 成功 has a Taiwan-town form listed first; the verb form is the one
  // a learner needs.
  const usable = pool.filter((f) =>
    rankMeanings(f.meanings ?? []).some((m) => isUsefulMeaning(m)),
  );
  const candidates = usable.length > 0 ? usable : pool;

  // When several traditional forms collapsed into one simplified character,
  // the source order is not a frequency order (后 lists "empress" before
  // "behind"). Choosing between them needs sense-frequency data we do not
  // have, so the first usable reading is kept and the word is flagged for
  // review; the high-frequency offenders are curated in word-overrides.json.
  return candidates[0];
}

/**
 * Every usable reading that shares the syllabus reading.
 *
 * Simplification merged several traditional characters into one, so 周 covers
 * 周 "circuit" and 週 "week", and 干 covers 乾 and 幹. The source picks one; we
 * keep all of them so no sense is silently lost, and flag the word for review
 * because the ordering between them is a judgement call, not a fact.
 */
function formsFor(meta: CompleteEntry | undefined, pinyin: string): WordForm[] {
  const forms = meta?.forms as WordForm[] | undefined;
  if (!forms || forms.length === 0) return [];
  const target = pinyin ? toNumeric(pinyin).toLowerCase() : "";
  const matching = target
    ? forms.filter((f) => (f.transcriptions?.numeric ?? "").toLowerCase() === target)
    : [];
  const pool: WordForm[] = matching.length > 0 ? matching : forms;
  return pool.filter((f) =>
    rankMeanings(f.meanings ?? []).some((m) => isUsefulMeaning(m)),
  );
}


function normalizeForMatch(text: string): string {
  return text
    .replace(/[“”"'’‘\s（）()、,，。.：:；;／/\-—…·]/g, "")
    .toLowerCase();
}

// ---------------------------------------------------------------------------
// Load sources
// ---------------------------------------------------------------------------

interface CompleteEntry {
  simplified: string;
  radical: string;
  level: string[];
  frequency?: number;
  pos?: string[];
  forms?: Array<{
    transcriptions?: { pinyin?: string; numeric?: string };
    meanings?: string[];
  }>;
}

const vocabRows = readCsv(path.join(VENDOR, "hsk", "vocabulary.csv"));
const charRows = readCsv(path.join(VENDOR, "hsk", "characters.csv"));
const writingRows = readCsv(path.join(VENDOR, "hsk", "handwriting.csv"));
const grammarRows = readCsv(path.join(VENDOR, "hsk", "grammar.csv"));
const taskRows = readCsv(path.join(VENDOR, "hsk", "tasks.csv"));
const topicRows = readCsv(path.join(VENDOR, "hsk", "topics.csv"));
const grammarEnRows = readCsv(path.join(VENDOR, "hsk", "grammar-en.csv"));
const syllabusRows = readCsv(path.join(VENDOR, "hsk", "syllabus.csv"));
const complete: CompleteEntry[] = JSON.parse(
  fs.readFileSync(path.join(VENDOR, "hsk", "complete-hsk-vocabulary.json"), "utf8"),
);
const unihan: Record<string, { strokes?: number; rs?: string; mandarin?: string; def?: string }> =
  JSON.parse(fs.readFileSync(path.join(VENDOR, "unihan", "chars.json"), "utf8"));

const completeByWord = new Map<string, CompleteEntry>();
for (const entry of complete) {
  if (!completeByWord.has(entry.simplified)) completeByWord.set(entry.simplified, entry);
}

// ---------------------------------------------------------------------------
// CC-CEDICT (CC BY-SA 4.0): fallback glosses for words missing from the
// older HSK dataset. Keyed by `simplified|numericpinyin` then `simplified`.
// ---------------------------------------------------------------------------

interface CedictEntry {
  meanings: string[];
  numeric: string;
}

const cedictByKey = new Map<string, CedictEntry>();
const cedictByWord = new Map<string, CedictEntry>();

{
  const text = fs.readFileSync(path.join(VENDOR, "cedict.u8"), "utf8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.*)\/$/);
    if (!match) continue;
    const [, , simplified, numeric, gloss] = match;
    const meanings = gloss
      .split("/")
      .map((g) => g.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (meanings.length === 0) continue;
    const key = `${simplified}|${numeric}`;
    // Several traditional forms can share one simplified form and reading
    // (周 for both 周 and 週). Merging keeps "week" next to "Zhou Dynasty"
    // so the ranking can put the useful sense first.
    const existing = cedictByKey.get(key);
    let entry: CedictEntry;
    if (existing) {
      const merged = [...existing.meanings];
      for (const meaning of meanings) {
        if (!merged.includes(meaning)) merged.push(meaning);
      }
      entry = { meanings: merged.slice(0, 12), numeric };
    } else {
      entry = { meanings, numeric };
    }
    cedictByKey.set(key, entry);
    if (!cedictByWord.has(simplified)) cedictByWord.set(simplified, entry);
  }
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/**
 * Resolve display pinyin and per-character tones.
 *
 * Many syllabus entries are written without syllable spaces (那邊 -> "nàbiān"),
 * which makes syllable counting impossible. When the token count disagrees with
 * the character count we fall back to per-character pinyin, which gives one
 * tone per hanzi. The syllabus spelling is preserved whenever it is usable.
 */
function analyseWord(hanzi: string, pinyin: string): {
  display: string;
  tones: Array<0 | 1 | 2 | 3 | 4>;
  repaired: boolean;
} {
  const chars = Array.from(hanzi).filter((c) => /[\u4e00-\u9fff]/.test(c));
  const syllables = splitSyllables(pinyin);
  const direct = pinyin ? toneSequence(pinyin) : [];

  if (pinyin && chars.length > 0 && syllables.length === chars.length && direct.length === chars.length) {
    return { display: pinyin, tones: direct, repaired: false };
  }

  const numeric = hanziPinyin(hanzi, { type: "array", toneType: "num" }) as string[];
  const symbolic = hanziPinyin(hanzi, { type: "array", toneType: "symbol" }) as string[];
  if (numeric.length !== chars.length) {
    return { display: pinyin, tones: direct, repaired: false };
  }

  const tones = numeric.map((syllable) => {
    const match = syllable.match(/(\d)$/);
    return match ? (parseInt(match[1], 10) as 0 | 1 | 2 | 3 | 4) : 0;
  });

  return { display: symbolic.join(" "), tones, repaired: true };
}

/**
 * Manual gloss fixes for words the open dictionaries miss entirely. Small on
 * purpose: anything that can be sourced should be sourced.
 */
interface WordOverride {
  meanings: string[];
  /**
   * Optional reading fix. The syllabus has a handful of entries whose neutral
   * tone was flattened to a full tone (东西 as dōng xī rather than dōng xi).
   * When present this replaces the analysed reading, not just the gloss.
   */
  pinyin?: string;
  tones?: Array<0 | 1 | 2 | 3 | 4>;
  note?: string;
}

const overridePath = path.join(VENDOR, "word-overrides.json");
const wordOverrides: Record<string, WordOverride | string> = fs.existsSync(overridePath)
  ? (JSON.parse(fs.readFileSync(overridePath, "utf8")) as Record<string, WordOverride | string>)
  : {};

const neutralTonePath = path.join(VENDOR, "neutral-tone.json");
const neutralTone: Record<string, string> = fs.existsSync(neutralTonePath)
  ? ((JSON.parse(fs.readFileSync(neutralTonePath, "utf8")) as { words?: Record<string, string> })
      .words ?? {})
  : {};


/**
 * Dictionary abbreviations and tags that mean something to a lexicographer and
 * nothing to a beginner. Curated overrides are written plain already; this is
 * the safety net for the raw open-dictionary glosses that remain.
 */
function plainGloss(value: string): string {
  return value
    .replace(/\s*,?\s*\betc\.?\b/gi, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\((coll\.)\)/g, "(spoken)")
    .replace(/\((slang)\)/g, "(spoken)")
    .replace(/\((fig\.)\)\s*/g, "")
    .replace(/\((math\.)\)/g, "(mathematics)")
    .replace(/\((idiom)\)/g, "(set phrase)")
    .replace(/\((honorific)\)/g, "(polite)")
    .replace(/\((archaic)\)/g, "(old-fashioned)")
    .replace(/\(old\)/g, "(old-fashioned)")
    .replace(/\((dialect)\)/g, "(regional)")
    .replace(/\((TCM)\)/g, "(traditional Chinese medicine)")
    .replace(/\((euphemism)\)/g, "(gentle word)")
    .replace(/\((interj\.)\)/g, "(exclamation)")
    .replace(/\((Tw)\)/g, "(Taiwan)")
    .replace(/\(\s*e\.g\.\s*,?\s*/gi, "(for example ")
    .replace(/\(\s*i\.e\.\s*,?\s*/gi, "(that is ")
    .replace(/\bsb's\b/g, "someone's")
    .replace(/\bsb\b/g, "someone")
    .replace(/\bsth's\b/g, "something's")
    .replace(/\bsth\b/g, "something")
    .replace(/\(as a correlative conjunction\)\s*/g, "(used in a pair: not only ... but also ...)")
    .replace(/\(in the passive voice\)/g, "(before the doer in a 被/叫/让 sentence)")
    .replace(/\s+([;,])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

const words: Word[] = [];
const seenWords = new Set<string>();
let repairedPinyin = 0;
let neutralised = 0;

vocabRows.forEach((row, index) => {
  const raw = row.Word;
  if (!raw || seenWords.has(raw)) return;
  seenWords.add(raw);

  // The syllabus disambiguates homograph senses with a trailing digit:
  // 本 vs 本1 vs 本2 are separate sense entries. The digit is metadata,
  // never part of the written form.
  const senseMatch = raw.match(/^(.*?)(\d+)$/);
  const hanzi = (senseMatch ? senseMatch[1] : raw).trim() || raw;
  const sense = senseMatch ? parseInt(senseMatch[2], 10) : 1;

  const levels = parseLevels(row.Level);
  const band = toBand(levels[0] ?? 1);
  const rawPinyin = (row.Pinyin || "").replace(/[-–—]/g, " ").replace(/\s+/g, " ").trim();
  // Sense-specific overrides win over whole-word ones so homographs can be
  // fixed independently (本 as a classifier is not 本 as "originally").
  // A reading-qualified key (调@diao4 vs 调@tiao2) covers the rows the
  // syllabus lists without a sense digit but with different pinyin.
  const override =
    wordOverrides[`${hanzi}|${sense}`] ??
    (rawPinyin ? wordOverrides[`${hanzi}@${toNumeric(rawPinyin).toLowerCase()}`] : undefined) ??
    wordOverrides[hanzi];
  let analysed = analyseWord(hanzi, rawPinyin);
  if (override && typeof override === "object" && override.pinyin) {
    const overrideTones = override.tones ?? toneSequence(override.pinyin);
    const hanCharacters = Array.from(hanzi).filter((c) => /[\u4e00-\u9fff]/.test(c));
    if (overrideTones.length === hanCharacters.length) {
      analysed = { display: override.pinyin, tones: overrideTones, repaired: false };
    }
  }
  // Citation forms from the syllabus keep a full tone on syllables that speech
  // neutralises: 谢谢 is printed xiè xiè and said xiè xie. Correct only the
  // tone, never the reading — the guard below rejects anything else.
  const neutral = neutralTone[hanzi];
  if (neutral && neutral !== analysed.display) {
    const hanCharacters = Array.from(hanzi).filter((c) => /[\u4e00-\u9fff]/.test(c));
    const neutralSyllables = splitSyllables(neutral);
    const sameLetters =
      neutralSyllables.map((s) => analyzeSyllable(s).plain).join("") ===
      splitSyllables(analysed.display).map((s) => analyzeSyllable(s).plain).join("");
    if (neutralSyllables.length === hanCharacters.length && sameLetters) {
      analysed = { display: neutral, tones: toneSequence(neutral), repaired: false };
      neutralised += 1;
    }
  }
  const pinyin = analysed.display;
  const meta = completeByWord.get(hanzi);
  const form = pickForm(meta, pinyin, hanzi);
  const sharedForms = formsFor(meta, pinyin);
  let meanings = rankMeanings(form?.meanings?.filter(Boolean) ?? []);
  let glossary = meta ? "complete-hsk-vocabulary" : "";
  // Append the senses of every other reading that shares this one, in source
  // order, so a learner is never shown a partial picture of the word.
  for (const other of sharedForms) {
    if (other === form) continue;
    for (const meaning of rankMeanings(other.meanings?.filter(Boolean) ?? [])) {
      if (!meanings.includes(meaning)) meanings.push(meaning);
    }
  }
  const mergedSenses = sharedForms.length > 1;

  if (meanings.length === 0) {
    const numericKey = pinyin ? toNumeric(pinyin) : "";
    const cedict = cedictByKey.get(`${hanzi}|${numericKey}`) ?? cedictByWord.get(hanzi);
    if (cedict) {
      meanings = rankMeanings(cedict.meanings);
      glossary = "cc-cedict";
    }
  }
  const pos = (row.PartOfSpeech || "")
    .split(/[、,;／/]/)
    .map((p) => p.trim())
    .filter(Boolean);

  const overrideMeanings =
    override && typeof override === "object" && Array.isArray(override.meanings)
      ? override.meanings
      : null;
  const curated = overrideMeanings !== null;
  if (overrideMeanings) {
    meanings = overrideMeanings;
    glossary = "manual-override";
  }

  meanings = meanings.map((m) => plainGloss(m)).filter(Boolean);

  const reviewFlags: string[] = [];
  if (meanings.length === 0) reviewFlags.push("missing-english");
  // A curated gloss resolves the ambiguity, so it leaves the review queue.
  if (mergedSenses && !curated) reviewFlags.push("gloss-variant");
  if (!pinyin) reviewFlags.push("missing-pinyin");
  if (analysed.repaired) repairedPinyin += 1;
  if (levels.length === 0) reviewFlags.push("missing-level");

  const firstChar = Array.from(hanzi).find((c) => /[\u4e00-\u9fff]/.test(c)) ?? "";
  const unihanInfo = unihan[firstChar];
  const rsRadical = unihanInfo?.rs ? parseInt(unihanInfo.rs.split(".")[0], 10) : NaN;

  words.push({
    id: `w${pad(index + 1, 5)}`,
    hanzi,
    sense,
    pinyin,
    pinyinNumeric: pinyin ? toNumeric(pinyin) : "",
    tones: analysed.tones,
    band,
    bands: levels,
    pos: pos.length > 0 ? pos : (meta?.pos ?? []),
    meanings,
    reviewFlags,
    radical: meta?.radical || kangxiToHanzi(rsRadical),
    frequency: meta?.frequency ?? null,
    chars: Array.from(hanzi).filter((c) => /[\u4e00-\u9fff]/.test(c)),
    unitId: "",
    audioKey: `w${pad(index + 1, 5)}`,
    sources: ["ofou/hsk", ...(glossary ? [glossary] : [])],
  });
});

// Words that exist in the complete list but not the 2025 syllabus are excluded:
// the spine follows the current official standard.

// ---------------------------------------------------------------------------
// Characters
// ---------------------------------------------------------------------------

const writingSet = new Set(writingRows.map((r) => r.Character).filter(Boolean));

const charBandById = new Map<string, HskBand>();
for (const row of charRows) {
  const ch = row.Character;
  if (!ch) continue;
  const levels = parseLevels(row.Level);
  if (levels.length > 0 && !charBandById.has(ch)) {
    charBandById.set(ch, toBand(levels[0]));
  }
}

const wordsByChar = new Map<string, string[]>();
for (const word of words) {
  for (const ch of word.chars) {
    const list = wordsByChar.get(ch) ?? [];
    if (list.length < 12) list.push(word.hanzi);
    wordsByChar.set(ch, list);
  }
}

const characters: CharacterEntry[] = [];
for (const [hanzi, band] of charBandById) {
  const info = unihan[hanzi];
  const rs = info?.rs?.split(".")[0];
  characters.push({
    id: `c${hanzi.codePointAt(0)!.toString(16)}`,
    hanzi,
    pinyin: info?.mandarin || "",
    tones: info?.mandarin ? toneSequence(info.mandarin) : [],
    radical: rs ? kangxiToHanzi(parseInt(rs, 10)) : null,
    strokes: info?.strokes ?? null,
    band,
    writing: writingSet.has(hanzi),
    words: wordsByChar.get(hanzi) ?? [],
    audioKey: `c${hanzi.codePointAt(0)!.toString(16)}`,
  });
}
characters.sort((a, b) => a.band - b.band || a.hanzi.localeCompare(b.hanzi));

function kangxiToHanzi(radicalNumber: number): string | null {
  if (!Number.isFinite(radicalNumber) || radicalNumber < 1 || radicalNumber > 214) return null;
  return String.fromCodePoint(0x2f00 + radicalNumber - 1).normalize("NFKC");
}

// ---------------------------------------------------------------------------
// Grammar
// ---------------------------------------------------------------------------

/** Best-effort English gloss: match the official point against the glossed list. */
const grammarEnByBand = new Map<number, Record<string, string>[]>();
for (const row of grammarEnRows) {
  const level = parseInt(row.level, 10);
  if (!Number.isFinite(level)) continue;
  const band = toBand(level);
  const list = grammarEnByBand.get(band) ?? [];
  list.push(row as unknown as Record<string, string>);
  grammarEnByBand.set(band, list);
}

/**
 * Machine-drafted English for points the official gloss list does not cover.
 * Every entry here is marked `auto-drafted` on the point so a reviewer can find
 * it, and none of it is presented as official.
 */
interface GrammarEnrichment {
  title_en: string;
  pattern: string;
  /** Optional plain-English pattern card shown above the official formula. */
  pattern_plain?: string;
  explanation: string;
  example_en: string;
}

const enrichmentPath = path.join(VENDOR, "grammar-enrichment.json");
const grammarEnrichment: Record<string, GrammarEnrichment> = fs.existsSync(enrichmentPath)
  ? (JSON.parse(fs.readFileSync(enrichmentPath, "utf8")) as Record<string, GrammarEnrichment>)
  : {};

/**
 * In-band examples, written for this course.
 *
 * The syllabus files a grammar point's examples under the point, not under a
 * vocabulary level, so a unit-1 point ships sentences whose words are taught in
 * unit 12. The unit page already prefers any example the learner can read, but
 * for 28 band-1 points none existed. These are appended rather than substituted:
 * the official sentences stay, and the drill's "Official sentence" label stays
 * true.
 */
const inBandExamplesPath = path.join(VENDOR, "grammar-examples-in-band.json");
const inBandExamples: Record<string, Array<{ zh: string; en: string }>> = fs.existsSync(inBandExamplesPath)
  ? (JSON.parse(fs.readFileSync(inBandExamplesPath, "utf8")) as Record<
      string,
      Array<{ zh: string; en: string }>
    >)
  : {};

/**
 * Teacher-written notes for the points this course actually teaches.
 *
 * Two fields, both optional and both about Chinese rather than about the app:
 *
 *   - `trap` is the mistake the pattern produces. The pattern line says what a
 *     structure *is*; nothing in the official data says what learners get wrong
 *     with it, which is the one thing a beginner cannot infer.
 *   - `explanation` replaces the English when the official glossary's row is
 *     about a *different* word. The 还 row is the case that made this
 *     necessary: the glossary files 也 and 还 together and only explains 也, so
 *     the page was printing an official-looking sentence that never mentions
 *     the word in the title.
 *
 * An absent field falls through to the generated content. That keeps the page
 * honest: 41 of 70 band-1 points have a trap, and the other 29 simply do not
 * show the section.
 */
/**
 * English for the examples the official sources leave untranslated.
 *
 * The syllabus translates exactly one example per point — the first — and
 * sometimes not even that. That left 633 of 2,410 examples with no English at
 * all, which is fine for a reference list and useless for the beginner the
 * course is for: 她高高的个子，大大的眼睛 on a unit page with no gloss is a
 * wall of characters. Keyed by sentence so re-ordering cannot mis-pair.
 *
 * `corrections` repairs the two sentences that are corrupt in the syllabus
 * itself (a displaced 我儿子, a stray 我 before 走进).
 */
const exampleTranslationsPath = path.join(VENDOR, "grammar-example-translations.json");
const exampleTranslationFile: {
  translations?: Record<string, string>;
  corrections?: Record<string, { zh: string; en: string }>;
} = fs.existsSync(exampleTranslationsPath)
  ? (JSON.parse(fs.readFileSync(exampleTranslationsPath, "utf8")) as {
      translations?: Record<string, string>;
      corrections?: Record<string, { zh: string; en: string }>;
    })
  : {};
const exampleTranslations = exampleTranslationFile.translations ?? {};
const exampleCorrections = exampleTranslationFile.corrections ?? {};
/** Corrected sentence -> its English, since the examples now carry the fixed text. */
const correctedEnglish: Record<string, string> = Object.fromEntries(
  Object.values(exampleCorrections).map((fix) => [fix.zh, fix.en]),
);

const grammarNotesPath = path.join(ROOT, "content", "grammar", "notes.json");
const grammarNotes: Record<string, { trap?: string; explanation?: string }> = fs.existsSync(
  grammarNotesPath,
)
  ? (JSON.parse(fs.readFileSync(grammarNotesPath, "utf8")) as Record<
      string,
      { trap?: string; explanation?: string }
    >)
  : {};

function findGrammarEn(band: number, content: string, subcategory: string) {
  const candidates = grammarEnByBand.get(band) ?? [];
  const target = normalizeForMatch(content);
  if (!target) return null;
  let best: { row: Record<string, string>; score: number } | null = null;
  for (const row of candidates) {
    const point = normalizeForMatch(row.point ?? "");
    const pattern = normalizeForMatch(row.pattern ?? "");
    let score = 0;
    if (point && (point === target || pattern === target)) score = 100;
    else if (point && (target.includes(point) || point.includes(target))) {
      score = 60 + Math.min(point.length, target.length);
    } else if (point && subcategory && point.includes(normalizeForMatch(subcategory))) {
      score = 20;
    }
    if (score > 0 && (!best || score > best.score)) best = { row, score };
  }
  return best && best.score >= 60 ? best.row : null;
}

const GRAMMAR_CATEGORY_EN: Record<string, string> = {
  语素: "Word parts",
  词类: "Word classes",
  短语: "Phrases",
  句子成分: "Sentence elements",
  "句子的类型": "Sentence types",
  "动作的态": "Aspect",
  特殊表达法: "Special expressions",
  "语段（句群）": "Discourse",
  固定格式: "Fixed expressions",
};

/**
 * The syllabus's Examples cell is hard-wrapped to fit a spreadsheet column, and
 * the wraps fall mid-sentence: 按说，以方平的能力…毅然选 / 择回乡工作。 Read line
 * by line, those wraps became examples that stop in the middle of a word, and
 * the audio then read them aloud that way.
 *
 * A wrap is a line with no sentence-final punctuation that is long enough not
 * to be a bare enumeration. Measured across the syllabus: every bare list
 * (一个、两百、五十八 …) is under 32 characters, and every wrapped fragment is
 * at least 35. `lib/content/grammar-examples.test.ts` holds that invariant.
 */
const BARE_ENUMERATION_MAX = 32;

function joinWrappedExamples(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const previous = out.length > 0 ? out[out.length - 1]! : null;
    const continuesPrevious =
      previous !== null && previous.length >= BARE_ENUMERATION_MAX && !endsSentence(previous);
    if (continuesPrevious) out[out.length - 1] = previous + line;
    else out.push(line);
  }
  return out;
}

/** Does this line close a sentence, so a following line must be a new example? */
function endsSentence(line: string): boolean {
  return /[。？！…]$|[）”』」]$/.test(line.trim());
}

/**
 * Plain labels for the grammar browse filters and unit cards.
 *
 * The official English glossary names the same things linguists do: "Aspect",
 * "Multi-clause sentences", "Word classes". Those are accurate and no help to
 * a beginner deciding what to read next. The mapping is deliberately short —
 * only labels that leaked terminology.
 */
const CATEGORY_PLAIN: Record<string, string> = {
  "Word classes": "Kinds of words",
  "Fixed expressions": "Set phrases",
  "Sentence types": "Kinds of sentences",
  "Multi-clause sentences": "Joining sentences",
  "Sentence elements": "Parts of a sentence",
  "Parts of the sentence": "Parts of a sentence",
  "Word parts": "Word building",
  "Special sentence patterns": "Special patterns",
  "Discourse": "Linking ideas",
  Aspect: "Finished and ongoing actions",
};

function plainCategory(label: string): string {
  return CATEGORY_PLAIN[label] ?? label;
}

const grammar: GrammarPoint[] = grammarRows.map((row, index) => {
  const levels = parseLevels(row.Level);
  const band = toBand(levels[0] ?? 1);
  const id = `g${pad(index + 1, 3)}`;
  const en = findGrammarEn(band, row.Content || "", row.Subcategory || "");
  const drafted = grammarEnrichment[id] ?? null;

  const rawExamples = joinWrappedExamples(
    (row.Examples || "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  ).flatMap((line) => {
    // A correction may split one cell line into several examples, when the
    // syllabus ran two sentences together on one line.
    const fixed = exampleCorrections[line]?.zh ?? line;
    return fixed.split("\n");
  });

  const sameSentence = (a: string, b: string) =>
    normalizeForMatch(a) === normalizeForMatch(b);

  const examples: GrammarPoint["examples"] = rawExamples.map((zh, i) => ({
    zh,
    en:
      (i === 0 && en?.exampleChinese && sameSentence(en.exampleChinese, zh)
        ? en.exampleEnglish
        : null) ??
      correctedEnglish[zh] ??
      exampleTranslations[zh] ??
      (i === 0 ? (drafted?.example_en ?? null) : null),
    source: "syllabus" as const,
  }));

  /**
   * The official English glossary pairs each point with its own example
   * sentence, and that sentence is usually *not* the one printed in the
   * grammar list (only 3 of 428 overlap). Dropping it threw away hundreds of
   * officially translated sentences, so it is kept as an extra example.
   */
  if (en?.exampleChinese && en.exampleEnglish) {
    const already = rawExamples.some((zh) => sameSentence(zh, en.exampleChinese!));
    if (!already) {
      examples.push({
        zh: en.exampleChinese,
        en: en.exampleEnglish,
        source: "glossary",
      });
    }
  }

  for (const extra of inBandExamples[id] ?? []) {
    if (examples.some((entry) => sameSentence(entry.zh, extra.zh))) continue;
    examples.push({ zh: extra.zh, en: extra.en, source: "authored" });
  }

  const sources: string[] = ["ofou/hsk"];
  if (en) sources.push("grammar-en");
  if (!en && drafted) sources.push("grammar-enrichment (auto)");

  const note = grammarNotes[id];
  const authoredExplanation = note?.explanation?.trim() || null;
  const trap = note?.trap?.trim() || null;
  if (authoredExplanation || trap) sources.push("grammar-notes (authored)");

  return {
    id,
    band,
    order: index + 1,
    category: row.Category || "",
    categoryEnglish: plainCategory(
      en?.categoryEnglish || GRAMMAR_CATEGORY_EN[row.Category || ""] || "",
    ),
    subcategory: row.Subcategory || null,
    detail: row.Detail || null,
    title: row.Content || row.Subcategory || row.Category || `Grammar ${index + 1}`,
    titleEnglish: drafted?.title_en ?? null,
    pattern: drafted?.pattern_plain || en?.pattern || drafted?.pattern || row.Detail || null,
    explanation: authoredExplanation || en?.explanation || drafted?.explanation || null,
    explanationSource: authoredExplanation
      ? "authored"
      : en
        ? "official-en"
        : drafted
          ? "auto-drafted"
          : "none",
    trap,
    examples: examples.length > 0 ? examples : [{ zh: "", en: null }],
    audioKey: id,
    sources,
  } as GrammarPoint;
});

// ---------------------------------------------------------------------------
// Tasks and topics
// ---------------------------------------------------------------------------

const tasks: Task[] = taskRows.map((row, index) => ({
  id: `t${pad(index + 1, 4)}`,
  band: toBand(parseLevels(row.Level)[0] ?? 1),
  type: row.TaskType || "",
  text: row.TaskExample || "",
}));

const topics: Topic[] = topicRows.map((row, index) => ({
  id: `p${pad(index + 1, 4)}`,
  band: toBand(parseLevels(row.Level)[0] ?? 1),
  topic: row.Topic || "",
  subtopic: row.Subtopic || "",
  items: row.Items || "",
}));

// ---------------------------------------------------------------------------
// Units
// ---------------------------------------------------------------------------

const SCENARIOS: Record<HskBand, string[]> = {
  1: [
    "Meeting someone for the first time",
    "At a tea house with a new colleague",
    "Buying breakfast from a street vendor",
    "Asking for directions in a shopping centre",
    "Calling a friend about weekend plans",
  ],
  2: [
    "Ordering at a small noodle restaurant",
    "Taking a taxi across town",
    "Shopping for clothes and bargaining",
    "Visiting a friend's family home",
    "Booking a train ticket at the station",
  ],
  3: [
    "Talking about your week with a flatmate",
    "At the doctor's describing symptoms",
    "Returning a faulty item to a shop",
    "Making plans for the Spring Festival",
    "Describing a film you just watched",
  ],
  4: [
    "A job interview at a small company",
    "Debating the best way to learn something",
    "Describing a city you grew up in",
    "Handling a delayed flight",
    "Explaining a problem to your landlord",
  ],
  5: [
    "A team meeting about a slipping deadline",
    "Discussing a news story with a friend",
    "Negotiating a contract renewal",
    "Talking about health and exercise habits",
    "Giving feedback on a colleague's work",
  ],
  6: [
    "Presenting a proposal to a board",
    "A seminar discussion on urbanisation",
    "Writing a formal complaint",
    "Debating environmental policy",
    "Explaining a technical trade-off",
  ],
  7: [
    "A research seminar in your field",
    "Analysing an editorial in a newspaper",
    "Chairing a cross-cultural negotiation",
    "Discussing classical literature",
    "Briefing a minister on policy",
  ],
};

const BAND_TITLE: Record<HskBand, string> = {
  1: "First words",
  2: "Everyday exchanges",
  3: "Getting things done",
  4: "Opinions and stories",
  5: "Work and the world",
  6: "Precise and formal",
  7: "Advanced discourse",
};

const units: Unit[] = [];
const bandUnitCounters = new Map<HskBand, number>();

/**
 * Bands 1 and 2 follow authored syllabuses; later bands still chunk in the
 * generated order. The position maps turn a syllabus into a sort key, so the
 * chunking loop below produces exactly the authored sets and nothing else has
 * to know about the syllabus.
 *
 * A syllabus entry may name a homograph sense with `#2` (花#2 is the flower,
 * 花 is the money spent, 点#2 is the restaurant verb). Without it the first
 * sense is used, which is what a single-row word wants anyway.
 */
function syllabusWordKey(hanzi: string, sense: number): string {
  return `${hanzi}#${sense}`;
}

function parseSyllabusWord(entry: string): { hanzi: string; sense: number } {
  const match = entry.match(/^(.*?)#(\d+)$/);
  if (!match) return { hanzi: entry, sense: 1 };
  return { hanzi: match[1]!, sense: parseInt(match[2]!, 10) };
}

const band1Position = new Map<string, number>(
  BAND1_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band2Position = new Map<string, number>(
  BAND2_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band3Position = new Map<string, number>(
  BAND3_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band4Position = new Map<string, number>(
  BAND4_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band5Position = new Map<string, number>(
  BAND5_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band6Position = new Map<string, number>(
  BAND6_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band7Position = new Map<string, number>(
  BAND7_SYLLABUS.flatMap((unit) => unit.words).map((entry, index) => {
    const word = parseSyllabusWord(entry);
    return [syllabusWordKey(word.hanzi, word.sense), index] as const;
  }),
);
const band1GrammarPosition = new Map<string, number>(
  BAND1_SYLLABUS.flatMap((unit) => unit.grammar).map((id, index) => [id, index]),
);

function teachingOrder(band: HskBand) {
  const positions =
    band === 1
      ? band1Position
      : band === 2
        ? band2Position
        : band === 3
          ? band3Position
          : band === 4
            ? band4Position
            : band === 5
              ? band5Position
              : band === 6
                ? band6Position
                : band === 7
                  ? band7Position
                  : null;
  return (left: Word, right: Word): number => {
    if (!positions) return 0;
    const a = positions.get(syllabusWordKey(left.hanzi, left.sense)) ?? Number.MAX_SAFE_INTEGER;
    const b = positions.get(syllabusWordKey(right.hanzi, right.sense)) ?? Number.MAX_SAFE_INTEGER;
    if (a !== b) return a - b;
    // Two senses of one spelling keep the generated order between them.
    return left.hanzi.localeCompare(right.hanzi) || left.sense - right.sense;
  };
}

function authoredSlice(
  bandWords: Word[],
  entries: readonly string[],
  used: Set<string> = new Set<string>(),
): Word[] {
  return entries
    .map((entry) => {
      const { hanzi, sense } = parseSyllabusWord(entry);
      const word = bandWords.find(
        (candidate) =>
          candidate.hanzi === hanzi && candidate.sense === sense && !used.has(candidate.id),
      );
      if (word) used.add(word.id);
      return word;
    })
    .filter((word): word is Word => Boolean(word));
}

for (const band of HSK_BANDS) {
  const bandWords = words.filter((w) => w.band === band).sort(teachingOrder(band));
  const size = BAND_UNIT_SIZE[band];
  const bandGrammar = grammar.filter((g) => g.band === band);
  const bandTopics = topics.filter((t) => t.band === band);
  const bandTasks = tasks.filter((t) => t.band === band);
  const count = Math.ceil(bandWords.length / size);
  const grammarPerUnit = bandGrammar.length / Math.max(count, 1);
  const authored =
    band === 1
      ? BAND1_SYLLABUS
      : band === 2
        ? BAND2_SYLLABUS
        : band === 3
          ? BAND3_SYLLABUS
          : band === 4
            ? BAND4_SYLLABUS
            : band === 5
              ? BAND5_SYLLABUS
              : band === 6
                ? BAND6_SYLLABUS
                : band === 7
                  ? BAND7_SYLLABUS
                  : null;
  if (authored && authored.length !== count) {
    throw new Error(
      `band ${band}: the authored syllabus has ${authored.length} units but the word count needs ${count}`,
    );
  }

  // One `used` set per band: a syllabus may legitimately list two rows that
  // share a written form (调 diào and 调 tiáo), and each must place a different
  // row rather than the first match being chosen twice.
  const bandUsed = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const authoredUnit = authored?.[i] ?? null;
    /**
     * Bands 1 and 2 take their unit sizes from the syllabus, not the chunker: a
     * unit can legitimately hold eight words or twelve, and forcing ten is how
     * words end up in units whose sentences cannot use them.
     */
    const slice = authoredUnit
      ? authoredSlice(bandWords, authoredUnit.words, bandUsed)
      : bandWords.slice(i * size, (i + 1) * size);
    const unitIndex = i + 1;
    const unitId = `hsk${band}-u${pad(unitIndex, 3)}`;
    const scenario = authoredUnit?.scenario ?? SCENARIOS[band][i % SCENARIOS[band].length];
    const topic = bandTopics[i % Math.max(bandTopics.length, 1)];
    const grammarFrom = Math.floor(i * grammarPerUnit);
    const grammarTo = Math.floor((i + 1) * grammarPerUnit);
    const authoredGrammar: readonly string[] | null =
      authoredUnit && "grammar" in authoredUnit && Array.isArray(authoredUnit.grammar)
        ? authoredUnit.grammar
        : null;
    const unitGrammar = authoredGrammar
      ? (authoredGrammar
          .map((id) => grammar.find((point) => point.id === id))
          .filter((point): point is GrammarPoint => Boolean(point)))
      : bandGrammar.slice(grammarFrom, Math.max(grammarTo, grammarFrom + 1));
    const task = bandTasks[i % Math.max(bandTasks.length, 1)];

    for (const word of slice) word.unitId = unitId;

    units.push({
      id: unitId,
      band,
      index: unitIndex,
      title: authoredUnit ? authoredUnit.title : `${BAND_TITLE[band]} ${unitIndex}`,
      subtitle: authoredUnit
        ? authoredUnit.subtitle
        : topic
          ? `${topic.topic} · ${topic.subtopic}`
          : scenario,
      scenario,
      canDo: authoredUnit
        ? authoredUnit.canDo
        : [
            task ? task.type : "Hold a short conversation",
            `Recognise and produce ${slice.length} new words`,
            unitGrammar.length > 0 ? `Use ${unitGrammar.length} new grammar pattern(s)` : "Recycle earlier grammar",
          ],
      wordIds: slice.map((w) => w.id),
      grammarIds: unitGrammar.map((g) => g.id),
      topicIds: topic ? [topic.id] : [],
      targetMinutes: BAND_TARGET_MINUTES[band],
      reviewStatus: "auto",
    });
    bandUnitCounters.set(band, unitIndex);
  }
}

// ---------------------------------------------------------------------------
// Manifest
// ---------------------------------------------------------------------------

const byBand: SpineManifest["byBand"] = {};
for (const band of HSK_BANDS) {
  byBand[String(band)] = {
    words: words.filter((w) => w.band === band).length,
    characters: characters.filter((c) => c.band === band).length,
    grammar: grammar.filter((g) => g.band === band).length,
    units: units.filter((u) => u.band === band).length,
  };
}

const syllabusLabel =
  syllabusRows.length > 0
    ? `HSK 3.0 (2025 syllabus): ${syllabusRows.length} bands, ${words.length} words`
    : `HSK 3.0: ${words.length} words`;

const manifest: SpineManifest = {
  generatedAt: "2026-11-27T00:00:00.000Z",
  syllabus: syllabusLabel,
  counts: {
    words: words.length,
    characters: characters.length,
    writingCharacters: characters.filter((c) => c.writing).length,
    grammar: grammar.length,
    tasks: tasks.length,
    topics: topics.length,
    units: units.length,
  },
  byBand,
  sources: CONTENT_SOURCES,
};

// ---------------------------------------------------------------------------
// Verify against the official syllabus table before writing
// ---------------------------------------------------------------------------

function expectedCumulative(field: "Words" | "Characters" | "Grammar"): number[] {
  return syllabusRows.map((row) => parseInt(row[`${field}Cumulative`] ?? "0", 10));
}

const errors: string[] = [];
const expectedWords = expectedCumulative("Words").at(-1) ?? 0;
const expectedChars = expectedCumulative("Characters").at(-1) ?? 0;
const expectedGrammar = expectedCumulative("Grammar").at(-1) ?? 0;

// The syllabus lists a word once per band it belongs to, so raw row count is the
// authoritative total. Deduplicated words are counted separately below.
if (expectedWords && vocabRows.length !== expectedWords) {
  errors.push(`vocabulary rows: got ${vocabRows.length}, syllabus says ${expectedWords}`);
}
if (expectedChars && characters.length !== expectedChars) {
  errors.push(`characters: got ${characters.length}, syllabus says ${expectedChars}`);
}
if (expectedGrammar && grammar.length !== expectedGrammar) {
  errors.push(`grammar: got ${grammar.length}, syllabus says ${expectedGrammar}`);
}

// Per-band expectation counts each word at the band where it is first
// introduced, matching how the spine assigns units.
const expectedBandCounts = new Map<number, number>();
const firstBandSeen = new Set<string>();
for (const row of vocabRows) {
  if (!row.Word || firstBandSeen.has(row.Word)) continue;
  firstBandSeen.add(row.Word);
  const levels = parseLevels(row.Level);
  const band = toBand(levels[0] ?? 1);
  expectedBandCounts.set(band, (expectedBandCounts.get(band) ?? 0) + 1);
}

for (const band of HSK_BANDS) {
  const expected = expectedBandCounts.get(band) ?? 0;
  const got = units
    .filter((u) => u.band === band)
    .reduce((sum, u) => sum + u.wordIds.length, 0);
  if (got !== expected) {
    errors.push(`band ${band} words: assigned ${got}, csv has ${expected}`);
  }
}

if (characters.length !== charRows.length) {
  errors.push(`characters: got ${characters.length}, csv has ${charRows.length}`);
}

if (errors.length > 0) {
  console.error("\nSpine verification failed:");
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

fs.mkdirSync(OUT, { recursive: true });

function writeJson(name: string, data: unknown) {
  const file = path.join(OUT, name);
  fs.writeFileSync(file, JSON.stringify(data));
  const kb = (fs.statSync(file).size / 1024).toFixed(0);
  console.log(`  ${name.padEnd(18)} ${kb.padStart(6)} KB`);
}

console.log(`\nBuilding HSK spine from ${path.relative(ROOT, VENDOR)}`);
writeJson("words.json", words);
writeJson("characters.json", characters);
writeJson("grammar.json", grammar);
writeJson("tasks.json", tasks);
writeJson("topics.json", topics);
writeJson("units.json", units);
writeJson("manifest.json", manifest);

// Human work queue for content review.
const flagged = words.filter((w) => w.reviewFlags.length > 0);
const reviewCsv = [
  "id,hanzi,pinyin,band,flags",
  ...flagged.map((w) => [w.id, w.hanzi, w.pinyin, w.band, w.reviewFlags.join("|")].join(",")),
].join("\n");
fs.writeFileSync(path.join(OUT, "review-queue.csv"), `${reviewCsv}\n`);

console.log(`\nSyllabus: ${syllabusLabel}`);
console.log(`Units:    ${units.length} (${HSK_BANDS.map((b) => `L${b}:${bandUnitCounters.get(b)}`).join(" ")})`);
console.log(`Flagged:  ${words.filter((w) => w.reviewFlags.length > 0).length} words need review`);
console.log(`Pinyin:   ${repairedPinyin} words re-syllabified from the syllabus spelling`);
console.log(`Neutral:  ${neutralised} words given their spoken neutral tone\n`);
