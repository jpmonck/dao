#!/usr/bin/env node
/**
 * Build the character graph and the full character index.
 *
 *   pnpm content:characters
 *
 * Emits two files with different jobs:
 *
 *   character-graph.json  the 3,088 HSK characters, richly annotated. This is
 *                         the learning path and it is small enough to load.
 *   character-index.json  every character that has a recorded meaning in
 *                         CC-CEDICT (~10.8k), compact rows, sorted by
 *                         frequency. This is the reference browser.
 *
 * Why the split: at 370k dictionary entries the flat-JSON approach is
 * measurably dead (124 MB, 1.65 s to parse, 571 MB of heap), so the corpus is
 * served in tiers. Characters are the tractable tier — there are only ~10.8k
 * with meanings, and they are what a learner actually needs to decode.
 * See docs/CONTENT_SCALING.md.
 *
 * Inputs are vendored and offline: CJKVI IDS decomposition, Unihan readings and
 * radical/stroke data, CC-CEDICT glosses, and the spine's own frequency ranks.
 */

import fs from "node:fs";
import path from "node:path";

import { pinyin } from "pinyin-pro";

import {
  RADICAL_MEANING,
  RADICAL_VARIANTS,
  canonicalRadical,
  radicalBase,
} from "@/lib/characters/radicals";
import type { CharacterEntry, Word } from "@/content/schema";

const ROOT = process.cwd();
const VENDOR = path.join(ROOT, "content", "vendor");
const GENERATED = path.join(ROOT, "content", "generated");

const IDS_PATH = path.join(VENDOR, "unihan", "ids.txt");
const UNIHAN_EXTRA_PATH = path.join(VENDOR, "unihan", "all-chars.json");
const CHARACTERS_PATH = path.join(GENERATED, "characters.json");
const WORDS_PATH = path.join(GENERATED, "words.json");
const CEDICT_PATH = path.join(VENDOR, "cedict.u8");

const GRAPH_PATH = path.join(GENERATED, "character-graph.json");
const INDEX_PATH = path.join(GENERATED, "character-index.json");

/** Family lists are teaching units; keep them short enough to read. */
const FAMILY_LIMIT = 12;

// ---------------------------------------------------------------------------
// Readings
// ---------------------------------------------------------------------------

export type CueKind = "exact" | "syllable" | "initial" | "final" | "none";
export type ComponentRole = "semantic" | "phonetic" | "both" | "other";

interface Reading {
  base: string;
  tone: number;
}

function readingOf(character: string): Reading | null {
  const numbered = pinyin(character, { toneType: "num", type: "array" })[0];
  if (!numbered) return null;
  const match = /^([a-zü]+)(\d)?$/i.exec(numbered.toLowerCase());
  if (!match) return null;
  const base = match[1].replace(/ü/g, "v");
  if (base.length === 0) return null;
  return { base, tone: match[2] ? Number(match[2]) : 5 };
}

/**
 * `y` and `w` are spelling conventions, not consonants: `yu` and `wu` are the
 * rhymes ü and u with no initial. Treating them as initials invents a sound
 * relationship that is not there.
 */
function initialOf(syllable: string): string {
  if (/^[yw]/.test(syllable)) return "";
  const match = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcs]?)/.exec(syllable);
  return match ? match[1] : "";
}

function finalOf(syllable: string): string {
  if (/^yu/.test(syllable)) return `ü${syllable.slice(2)}`;
  if (/^yi/.test(syllable)) return `i${syllable.slice(2)}`;
  if (/^y/.test(syllable)) return syllable.slice(1);
  if (/^wu/.test(syllable)) return `u${syllable.slice(2)}`;
  if (/^w/.test(syllable)) return syllable.slice(1);
  return syllable.slice(initialOf(syllable).length);
}

const CUE_RANK: Record<CueKind, number> = {
  exact: 4,
  syllable: 3,
  initial: 2,
  final: 1,
  none: 0,
};

export function cueFor(target: Reading, component: Reading): CueKind {
  if (component.base === target.base) {
    return component.tone === target.tone ? "exact" : "syllable";
  }
  if (component.base === "") return "none";
  if (initialOf(component.base) !== "" && initialOf(component.base) === initialOf(target.base)) {
    return "initial";
  }
  if (finalOf(component.base) !== "" && finalOf(component.base) === finalOf(target.base)) {
    return "final";
  }
  return "none";
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

/** IDS operators and structural glyphs carry no meaning. */
function isStructural(glyph: string): boolean {
  const code = glyph.codePointAt(0) ?? 0;
  if (code >= 0x2ff0 && code <= 0x2fff) return true;
  if (code >= 0x31c0 && code <= 0x31ef) return true;
  if (code >= 0xfe00 && code <= 0xfe0f) return true;
  return false;
}

function readIds(): Map<string, string> {
  const map = new Map<string, string>();
  const text = fs.readFileSync(IDS_PATH, "utf8");
  for (const line of text.split("\n")) {
    if (line.length === 0 || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const [, char, ids] = parts;
    if ([...char].length !== 1) continue;
    if (!map.has(char)) map.set(char, ids);
  }
  return map;
}

/**
 * CC-CEDICT leads with whatever sense the lexicographer listed first, which for
 * single characters is often a surname, a dynasty, a place abbreviation or a
 * note about the radical itself. Those are useless as component glosses, so we
 * score every *clause* rather than every entry: one entry like
 * "Qing dynasty; clear; clean" contains both a bad and a good answer.
 */
const NOISE = [
  /^surname /i,
  /\bsurname\b/i,
  /\bdynasty\b/i,
  /\bstate (during|in) /i,
  /\bprovince\b/i,
  /\bcounty\b/i,
  /\bcity in\b/i,
  /\briver in\b/i,
  /\bmountain in\b/i,
  /\bWade-Giles\b/i,
  /\bTaiwan pr\./i,
  /\bused in /i,
  /^variant of/i,
  /\bvariant of\b/i,
  /^old variant/i,
  /^archaic variant/i,
  /\beuphemistic\b/i,
  /^Japanese /i,
  /^see /i,
  /^see also /i,
  /^abbr\./i,
  /^erhua variant/i,
  /radical in Chinese characters/i,
  /^short name for /i,
  /^Kangxi radical /i,
  /^one of the /i,
  /^Chinese chess/i,
];

/** A capitalised lead word with no lower-case verb sense is usually a name. */
const PROPER_NOUN = /^[A-Z][a-z]+(?:,|\s|$)/;

function cleanGloss(meaning: string): string {
  return meaning
    .replace(/\s*\[[^\]]*\]\s*$/, "")
    .replace(/[\s,;:]+$/, "")
    .trim();
}

/** Split one dictionary entry into candidate clauses and score each. */
function scoredClauses(meanings: string[] | undefined) {
  if (!meanings) return [] as Array<{ text: string; score: number }>;
  const out: Array<{ text: string; score: number }> = [];
  for (const meaning of meanings) {
    for (const clause of meaning.split(";")) {
      const text = cleanGloss(clause).replace(/^\([^)]*\)\s*/, "").trim();
      if (text.length === 0) continue;
      // "three/3/" restates the gloss as a digit; it is not a meaning.
      if (/^\d+$/.test(text)) continue;
      let score = 0;
      for (const pattern of NOISE) if (pattern.test(text)) score -= 10;
      if (PROPER_NOUN.test(text)) score -= 6;
      // Teaching glosses are short. Long encyclopedic clauses are rarely the
      // sense a learner wants for a component.
      if (text.length > 40) score -= 2;
      if (text.length > 75) score -= 3;
      out.push({ text, score });
    }
  }
  return out;
}

/**
 * Curated plain glosses for the characters beginners meet first. The open
 * dictionary leads several of these with a grammar label ("exclamatory final
 * particle", "classifier indicating...") or a bracketed note ("transitive or
 * intransitive") that means nothing to someone starting out.
 */
const PLAIN_CHAR_GLOSS: Record<string, string> = {
  啊: "exclamation of surprise",
  么: "word ending, as in 什么 and 怎么",
  的: "of; word showing possession (我的 = my)",
  开: "to open; to start; to drive",
  些: "some; a few; several",
  份: "word for counting copies, portions, newspapers and reports",
  嘛: "spoken word like 吗 or 吧",
  辆: "word for counting vehicles",
  令: "to order; to make; word for counting a ream of paper",
  构: "to form; to build; structure",
  颗: "word for counting small round things",
  士: "scholar; soldier; person with a skill",
  艘: "word for counting ships",
  枚: "word for counting small flat or round things",
  剂: "word for counting a dose of medicine; potion",
  栋: "word for counting houses and buildings",
  陆: "land; six (written form)",
  棵: "word for counting trees and plants",
  赖: "to rely on; to blame",
  矣: "old written word ending, like modern 了",
  鼎: "ancient bronze pot on three legs",
  伯: "uncle; eldest brother",
  吏: "old government official",
  // Bare strokes and layout parts. The dictionary describes these as
  // "Kangxi radical N" boilerplate, which tells a beginner nothing.
  丿: "left-falling stroke",
  丨: "vertical stroke",
  亅: "vertical stroke with a hook",
  丶: "dot stroke",
  乙: "turning stroke",
  乚: "curved stroke",
  乛: "horizontal turning stroke",
  冂: "open box component",
  冖: "cover component",
  亠: "lid component",
  丷: "two-dot top component",
  宀: "roof component",
  匚: "open box component",
  匸: "hiding box component",
  彳: "stepping component",
  攴: "tapping component",
  攵: "tapping component",
};

/** Rewrite dictionary grammar labels in a character gloss as plain English. */
function plainCharGloss(text: string): string {
  return text
    .replace(/\s*\(transitive or intransitive\)\s*/gi, " ")
    .replace(/banker's anti-fraud numeral/gi, "written form")
    .replace(/\(adjective\)\s*/gi, "")
    .replace(/\(\s*coll\.\s*\)/g, "(spoken)")
    .replace(/\(old\)/g, "(old-fashioned)")
    .replace(/\(dialect\)/g, "(regional)")
    .replace(/\(\s*interjection\b/gi, "(exclamation")
    .replace(/\bclassifier for\b/gi, "word for counting")
    .replace(/\bclassifier indicating\b/gi, "word indicating")
    .replace(/\bclassifiers\b/gi, "counting words")
    .replace(/\bclassifier\b/gi, "counting word")
    .replace(/\binterjections\b/gi, "exclamations")
    .replace(/\binterjection\b/gi, "exclamation")
    .replace(/\bexclamatory final particle\b/gi, "word ending that shows feeling")
    .replace(/\b(?:final|sentence-final|modal|possessive) particle\b/gi, "ending word")
    .replace(/\bparticles\b/gi, "words")
    .replace(/\bparticle\b/gi, "word")
    .replace(/\bnumeral\b/gi, "number")
    .replace(/\bsuffix\b/gi, "ending")
    .replace(/\bprefix\b/gi, "beginning")
    .replace(/\bpronoun\b/gi, "word")
    .replace(/\bauxiliary\b/gi, "helper word")
    // Dictionary radical and stroke boilerplate: keep the plain name only.
    .replace(/^"([^"]+)"\s+(?:or\s+"([^"]+)"\s+)?(radical|component)\s+in Chinese characters.*$/i, (_m, a: string, b: string | undefined, kind: string) =>
      b ? `${a} or ${b} ${kind}` : `${a} ${kind}`,
    )
    .replace(/^"([^"]+)"\s+(radical|component)\s*\(Kangxi radical \d+\).*$/i, "$1 $2")
    .replace(/^"([^"]+)"\s+(radical|component)\s*\(Kangxi radical \d+\),.*$/i, "$1 $2")
    .replace(/^radical in Chinese characters.*$/i, "basic character component")
    .replace(/\s*\(in Chinese characters\).*$/i, "")
    .replace(/\s*\(Kangxi radical \d+\)\s*$/i, "")
    .replace(/^Kangxi radical \d+,\s*(?:known as|aka)\s*/i, "")
    .replace(/\bold variants? of\b/gi, "old form of")
    .replace(/\beuphemistic variant of\b/gi, "old form of")
    .replace(/\bvariants? of\b/gi, "another form of")
    .replace(/\s*,?\s*\betc\.?\b/gi, "")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s,;:]+$/, "")
    .trim();
}

function usefulGloss(meanings: string[] | undefined, hanzi?: string): string | null {
  const curated = hanzi ? PLAIN_CHAR_GLOSS[hanzi] : undefined;
  if (curated) return curated;
  const best = scoredClauses(meanings).sort((a, b) => b.score - a.score)[0]?.text;
  return best ? plainCharGloss(best).slice(0, 90) : null;
}

function rankedGlosses(
  meanings: string[] | undefined,
  limit = 3,
  hanzi?: string,
): string[] {
  const curated = hanzi ? PLAIN_CHAR_GLOSS[hanzi] : undefined;
  if (curated) return [curated];
  const seen = new Set<string>();
  const out: string[] = [];
  const ranked = scoredClauses(meanings).sort((a, b) => b.score - a.score);
  for (const { text } of ranked) {
    const plain = plainCharGloss(text);
    if (plain.length === 0 || seen.has(plain)) continue;
    seen.add(plain);
    out.push(plain);
    if (out.length === limit) break;
  }
  return out;
}

function readCedict(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const text = fs.readFileSync(CEDICT_PATH, "utf8");
  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.*)\/$/);
    if (!match) continue;
    const [, , simplified, , gloss] = match;
    if ([...simplified].length !== 1) continue;
    const meanings = gloss
      .split("/")
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (meanings.length === 0) continue;
    // One character has several entries (青 is both "blue/green" and a place
    // abbreviation) and the useful sense is not always in the first.
    const existing = map.get(simplified) ?? [];
    for (const meaning of meanings) {
      if (!existing.includes(meaning)) existing.push(meaning);
    }
    map.set(simplified, existing.slice(0, 20));
  }
  return map;
}

interface RichChar {
  strokes?: number;
}

function readRichChars(): Map<string, RichChar> {
  const file = path.join(VENDOR, "unihan", "chars.json");
  if (!fs.existsSync(file)) return new Map();
  return new Map(
    Object.entries(JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, RichChar>),
  );
}

function readUnihanExtra(): Map<string, { strokes: number; radical: string | null }> {
  const map = new Map<string, { strokes: number; radical: string | null }>();
  if (!fs.existsSync(UNIHAN_EXTRA_PATH)) return map;
  const raw = JSON.parse(fs.readFileSync(UNIHAN_EXTRA_PATH, "utf8")) as Record<
    string,
    { strokes?: number; radical?: string | null }
  >;
  for (const [char, value] of Object.entries(raw)) {
    if (typeof value.strokes !== "number") continue;
    map.set(char, { strokes: value.strokes, radical: value.radical ?? null });
  }
  return map;
}

// ---------------------------------------------------------------------------
// Analysis
// ---------------------------------------------------------------------------

interface Analysis {
  ids: string;
  components: string[];
  semantic: string | null;
  phonetic: { char: string; cue: CueKind } | null;
}

function analyze(hanzi: string, radical: string | null, ids: Map<string, string>): Analysis {
  const target = readingOf(hanzi);
  const raw = ids.get(hanzi) ?? "";
  const leaves = [...raw].filter(
    (glyph) => !isStructural(glyph) && glyph !== hanzi && /\p{Script=Han}/u.test(glyph),
  );

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const glyph of leaves) {
    if (seen.has(glyph)) continue;
    seen.add(glyph);
    ordered.push(glyph);
  }

  // `radical` is the canonical label (艹), but the variant table is keyed by the
  // Kangxi form (艸), so look both up.
  const baseRadical = radicalBase(radical);
  const variants = baseRadical ? (RADICAL_VARIANTS[baseRadical] ?? []) : [];
  const semantic =
    ordered.find(
      (glyph) => glyph === radical || glyph === baseRadical || variants.includes(glyph),
    ) ?? null;

  let phonetic: { char: string; cue: CueKind } | null = null;
  if (target) {
    for (const glyph of ordered) {
      if (glyph === semantic) continue;
      const reading = readingOf(glyph);
      if (!reading) continue;
      const cue = cueFor(target, reading);
      if (!phonetic || CUE_RANK[cue] > CUE_RANK[phonetic.cue]) {
        phonetic = { char: glyph, cue };
      }
    }
  }

  return { ids: raw, components: ordered, semantic, phonetic };
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export interface GraphComponent {
  char: string;
  pinyin: string | null;
  gloss: string | null;
  role: ComponentRole;
}

export interface CharacterGraphEntry {
  /** The raw IDS string, so the detail page can show the structure. */
  ids: string;
  components: GraphComponent[];
  phonetic: { char: string; cue: CueKind } | null;
  /** Characters in the spine sharing this phonetic component. */
  family: string[];
  gloss: string[];
}

function build() {
  const ids = readIds();
  const cedict = readCedict();
  const rich = readRichChars();
  const extra = readUnihanExtra();
  const spineCharacters = JSON.parse(
    fs.readFileSync(CHARACTERS_PATH, "utf8"),
  ) as CharacterEntry[];
  const words = JSON.parse(fs.readFileSync(WORDS_PATH, "utf8")) as Word[];

  // --- frequency, derived from the word corpus ----------------------------
  // A character's importance is how much of the *frequent* vocabulary leans on
  // it, so the rank is the best-ranked word that contains it, with a tie-break
  // on how many words use it.
  const bestRank = new Map<string, number>();
  const wordCount = new Map<string, number>();
  for (const word of words) {
    const rank = word.frequency;
    for (const char of word.chars) {
      if (typeof rank === "number" && rank > 0) {
        const existing = bestRank.get(char);
        if (existing === undefined || rank < existing) bestRank.set(char, rank);
      }
      wordCount.set(char, (wordCount.get(char) ?? 0) + 1);
    }
  }

  // --- rich graph, HSK characters only ------------------------------------
  const entries: Record<string, CharacterGraphEntry> = {};
  const familyOf = new Map<string, string[]>();

  for (const character of spineCharacters) {
    const radical = canonicalRadical(character.radical ?? null);
    const analysis = analyze(character.hanzi, radical, ids);

    const components: GraphComponent[] = analysis.components.map((glyph) => {
      // A bare radical form (艹, 氵, 讠) is not a word: read and gloss the
      // character it stands for, so a learner sees "草 / grass" rather than
      // "ǎo / no gloss recorded".
      const meaningChar = RADICAL_MEANING[glyph] ?? null;
      const reading = readingOf(meaningChar ?? glyph);
      const role: ComponentRole =
        glyph === analysis.semantic && glyph === analysis.phonetic?.char
          ? "both"
          : glyph === analysis.semantic
            ? "semantic"
            : glyph === analysis.phonetic?.char && analysis.phonetic.cue !== "none"
              ? "phonetic"
              : "other";
      const base = meaningChar ?? radicalBase(glyph);
      const gloss =
        (base ? usefulGloss(cedict.get(base), base) : null) ?? usefulGloss(cedict.get(glyph), glyph);
      return {
        char: glyph,
        pinyin: reading ? pinyin(meaningChar ?? glyph, { toneType: "symbol" }) : null,
        gloss,
        role,
      };
    });

    entries[character.hanzi] = {
      ids: analysis.ids,
      components,
      phonetic:
        analysis.phonetic && analysis.phonetic.cue !== "none" ? analysis.phonetic : null,
      family: [],
      gloss: rankedGlosses(cedict.get(character.hanzi), 3, character.hanzi),
    };

    if (analysis.phonetic && analysis.phonetic.cue !== "none") {
      const list = familyOf.get(analysis.phonetic.char) ?? [];
      list.push(character.hanzi);
      familyOf.set(analysis.phonetic.char, list);
    }
  }

  for (const [, members] of familyOf) {
    if (members.length < 2) continue;
    // A phonetic family is a teaching unit, not a philological dump: show the
    // closest members first, then the common ones, and stop before the list
    // turns into rare-character noise.
    const ranked = [...members].sort(
      (a, b) =>
        (bestRank.get(a) ?? Number.POSITIVE_INFINITY) -
        (bestRank.get(b) ?? Number.POSITIVE_INFINITY),
    );
    const kept = ranked.slice(0, FAMILY_LIMIT);
    for (const hanzi of kept) {
      const entry = entries[hanzi];
      if (entry) entry.family = kept;
    }
  }

  // --- full index: every character with a recorded meaning ----------------
  const universe = new Set<string>([...cedict.keys(), ...spineCharacters.map((c) => c.hanzi)]);
  const rows: Array<Array<string | number | null>> = [];

  for (const hanzi of universe) {
    const spineEntry = spineCharacters.find((entry) => entry.hanzi === hanzi) ?? null;
    const richEntry = rich.get(hanzi);
    const strokes =
      spineEntry?.strokes ?? richEntry?.strokes ?? extra.get(hanzi)?.strokes ?? null;
    const radical = canonicalRadical(
      spineEntry?.radical ?? extra.get(hanzi)?.radical ?? null,
    );

    const analysis = analyze(hanzi, radical, ids);
    const hasReading = readingOf(hanzi) !== null;
    const symbol = hasReading ? pinyin(hanzi, { toneType: "symbol" }) : null;
    const cue = analysis.phonetic && analysis.phonetic.cue !== "none" ? analysis.phonetic : null;

    rows.push([
      hanzi,
      symbol,
      strokes,
      radical,
      bestRank.get(hanzi) ?? null,
      wordCount.get(hanzi) ?? 0,
      spineEntry?.band ?? null,
      analysis.components.join(""),
      cue?.char ?? null,
      cue?.cue ?? null,
      rankedGlosses(cedict.get(hanzi), 2, hanzi).join("; "),
    ]);
  }

  // Frequency first: the browse page is "what to learn next", not alphabetical.
  rows.sort((a, b) => {
    const fa = typeof a[4] === "number" ? a[4] : Number.POSITIVE_INFINITY;
    const fb = typeof b[4] === "number" ? b[4] : Number.POSITIVE_INFINITY;
    if (fa !== fb) return fa - fb;
    const wa = typeof a[5] === "number" ? a[5] : 0;
    const wb = typeof b[5] === "number" ? b[5] : 0;
    if (wa !== wb) return wb - wa;
    return String(a[0]).localeCompare(String(b[0]));
  });

  const withPhonetic = Object.values(entries).filter((entry) => entry.phonetic).length;
  const families = [...familyOf.values()].filter((members) => members.length >= 3).length;
  const ranked = rows.filter((row) => typeof row[4] === "number").length;

  return {
    graph: {
      generatedAt: new Date().toISOString(),
      source:
        "CJKVI IDS decomposition (based on CHISE) + Unihan readings/radicals + CC-CEDICT glosses (CC BY-SA 4.0); frequencies from the HSK word corpus",
      counts: { characters: Object.keys(entries).length, withPhonetic, families },
      entries,
    },
    index: {
      generatedAt: new Date().toISOString(),
      version: 1,
      fields: [
        "hanzi",
        "pinyin",
        "strokes",
        "radical",
        "frequencyRank",
        "wordCount",
        "band",
        "components",
        "phonetic",
        "cue",
        "gloss",
      ],
      counts: {
        characters: rows.length,
        ranked,
        withStrokes: rows.filter((r) => typeof r[2] === "number").length,
      },
      rows,
    },
  };
}

function main() {
  const { graph, index } = build();

  fs.writeFileSync(GRAPH_PATH, JSON.stringify(graph));
  fs.writeFileSync(INDEX_PATH, JSON.stringify(index));

  const graphSize = fs.statSync(GRAPH_PATH).size;
  const indexSize = fs.statSync(INDEX_PATH).size;

  console.log(
    `graph: ${graph.counts.characters} HSK characters, ${graph.counts.withPhonetic} with a sound cue, ${graph.counts.families} families — ${(graphSize / 1024).toFixed(0)} KB`,
  );
  console.log(
    `index: ${index.counts.characters} characters (${index.counts.ranked} frequency-ranked, ${index.counts.withStrokes} with stroke count) — ${(indexSize / 1024).toFixed(0)} KB`,
  );
}

if (process.argv[1]?.includes("build-character-graph")) main();
