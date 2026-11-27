#!/usr/bin/env node
/**
 * How guessable is a character you have never seen?
 *
 *   pnpm phonetic:report [--band N]
 *
 * Judges every character in the HSK spine by what its *components* give you:
 * the sound of the phonetic part, compared with the character's real reading.
 * This is the skill native readers actually use — they decompose an unknown
 * character into a meaning field plus a sound hint, guess, and move on — and it
 * is measurable, so it belongs in the product as a curriculum constraint
 * rather than a marketing claim.
 *
 * Data: `content/vendor/unihan/ids.txt` (CJKVI IDS decomposition), Unihan
 * readings, and the spine's own pinyin. No network.
 *
 * The buckets are deliberately strict, because "the phonetic tells you the
 * sound" is only true about a third of the time and a learner who trusts it
 * blindly becomes confidently wrong.
 */

import fs from "node:fs";
import path from "node:path";

import { pinyin } from "pinyin-pro";

import type { HskBand } from "@/content/schema";
import { getCharacters } from "@/lib/content/load";

const ROOT = process.cwd();
const IDS_PATH = path.join(ROOT, "content", "vendor", "unihan", "ids.txt");

/** IDS operators and their arity: how many children to read off. */
const OPERATORS: Record<string, number> = {
  "⿰": 2,
  "⿱": 2,
  "⿲": 3,
  "⿳": 3,
  "⿴": 2,
  "⿵": 2,
  "⿶": 2,
  "⿷": 2,
  "⿸": 2,
  "⿹": 2,
  "⿺": 2,
  "⿻": 2,
};

export type CueKind = "exact" | "syllable" | "initial" | "final" | "none";

interface IdsEntry {
  /** Immediate children of the decomposition, in IDS order. */
  components: string[];
  /** True when the character is a single graphic unit (no decomposition). */
  atomic: boolean;
}

function readIds(): Map<string, IdsEntry> {
  const map = new Map<string, IdsEntry>();
  const lines = fs.readFileSync(IDS_PATH, "utf8").split("\n");
  for (const line of lines) {
    if (line.length === 0 || line.startsWith("#")) continue;
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    const char = parts[1];
    const ids = parts[2];
    if ([...char].length !== 1) continue;
    const components: string[] = [];
    let atomic = true;
    for (const glyph of ids) {
      if (OPERATORS[glyph] !== undefined) {
        atomic = false;
        continue;
      }
      // Structural filler and stroke glyphs are not meaning-bearing parts.
      if (/[\u2FF0-\u2FFF\u31C0-\u31EF㇀-㇯\uFE00-\uFE0F]/.test(glyph)) continue;
      components.push(glyph);
    }
    map.set(char, { components: [...new Set(components)], atomic });
  }
  return map;
}

/**
 * Reading of a single character as `{ base, tone }`, taken from pinyin-pro's
 * numeric form (`qing1`) so the tone is unambiguous. Neutral tone becomes 5.
 */
export function splitReading(character: string): { base: string; tone: number } | null {
  const numbered = pinyin(character, { toneType: "num", type: "array" })[0];
  if (!numbered) return null;
  const match = /^([a-zü]+)(\d)?$/i.exec(numbered.toLowerCase());
  if (!match) return null;
  const base = match[1].replace(/ü/g, "v");
  if (base.length === 0) return null;
  return { base, tone: match[2] ? Number(match[2]) : 5 };
}

/**
 * Pinyin initials, with one correction that matters for sound guessing: `y`
 * and `w` are spelling conventions, not consonants. `yu`/`wu` are both the
 * rhyme `ü`/`u` with no initial, so treating `y` and `w` as initials would
 * invent a sound relationship that is not there.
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
  const initial = initialOf(syllable);
  return syllable.slice(initial.length);
}

/**
 * Best cue any component offers. Components are tried in IDS order, and the
 * strongest available match wins: exact reading, same syllable with a
 * different tone, shared initial, shared final, nothing.
 */
export function bestCue(target: { base: string; tone: number }, readings: Array<{ base: string; tone: number }>): CueKind {
  let best: CueKind = "none";
  const rank: Record<CueKind, number> = { exact: 4, syllable: 3, initial: 2, final: 1, none: 0 };
  for (const reading of readings) {
    let cue: CueKind = "none";
    if (reading.base === target.base) {
      cue = reading.tone === target.tone ? "exact" : "syllable";
    } else if (
      initialOf(reading.base) !== "" &&
      initialOf(reading.base) === initialOf(target.base)
    ) {
      cue = "initial";
    } else if (
      finalOf(reading.base) !== "" &&
      finalOf(reading.base) === finalOf(target.base)
    ) {
      cue = "final";
    }
    if (rank[cue] > rank[best]) best = cue;
  }
  return best;
}

export interface CueRow {
  hanzi: string;
  band: HskBand;
  cue: CueKind;
  components: string[];
}

export interface CueReport {
  rows: CueRow[];
  totals: Record<CueKind, number>;
  byBand: Array<{ band: HskBand; total: number; totals: Record<CueKind, number> }>;
  /** Characters with no decomposition at all: pure whole-form memorisation. */
  atomic: number;
}

const EMPTY = (): Record<CueKind, number> => ({
  exact: 0,
  syllable: 0,
  initial: 0,
  final: 0,
  none: 0,
});

export function measurePhoneticCues(band?: HskBand): CueReport {
  const ids = readIds();
  const characters = getCharacters(band);
  const rows: CueRow[] = [];
  const totals = EMPTY();
  const bands = new Map<HskBand, Record<CueKind, number>>();
  let atomic = 0;

  for (const character of characters) {
    const entry = ids.get(character.hanzi);
    const target = splitReading(character.hanzi);
    if (!target) continue;
    if (!entry || entry.atomic || entry.components.length === 0) {
      atomic += 1;
      rows.push({ hanzi: character.hanzi, band: character.band as HskBand, cue: "none", components: [] });
      totals.none += 1;
      const bucket = bands.get(character.band as HskBand) ?? EMPTY();
      bucket.none += 1;
      bands.set(character.band as HskBand, bucket);
      continue;
    }

    const readings = entry.components
      .map((component) => splitReading(component))
      .filter((reading): reading is { base: string; tone: number } => reading !== null);

    const cue = bestCue(target, readings);
    rows.push({
      hanzi: character.hanzi,
      band: character.band as HskBand,
      cue,
      components: entry.components,
    });
    totals[cue] += 1;
    const bucket = bands.get(character.band as HskBand) ?? EMPTY();
    bucket[cue] += 1;
    bands.set(character.band as HskBand, bucket);
  }

  const byBand = [...bands.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([entryBand, entryTotals]) => ({
      band: entryBand,
      total: Object.values(entryTotals).reduce((sum, n) => sum + n, 0),
      totals: entryTotals,
    }));

  return { rows, totals, byBand, atomic };
}

function pct(part: number, whole: number): string {
  if (whole === 0) return "0%";
  return `${((part / whole) * 100).toFixed(1)}%`;
}

const BAND_LABELS: Record<number, string> = {
  1: "HSK 1",
  2: "HSK 2",
  3: "HSK 3",
  4: "HSK 4",
  5: "HSK 5",
  6: "HSK 6",
  7: "HSK 7-9",
};

function main() {
  const args = process.argv.slice(2);
  const bandArg = args.includes("--band") ? Number(args[args.indexOf("--band") + 1]) : undefined;
  const band = bandArg && bandArg >= 1 && bandArg <= 7 ? (bandArg as HskBand) : undefined;

  const report = measurePhoneticCues(band);
  const total = report.rows.length;

  console.log(
    `\nPhonetic guessability of the HSK spine${band ? ` (${BAND_LABELS[band]})` : ""}`,
  );
  console.log("Source: CJKVI IDS decomposition + Unihan readings, no network\n");
  console.log(
    "Bucket      Meaning                                            Count   Share",
  );
  console.log("----------  -------------------------------------------------  -----  ------");
  const labels: Array<[CueKind, string]> = [
    ["exact", "phonetic gives the exact syllable and tone"],
    ["syllable", "right syllable, wrong tone"],
    ["initial", "same initial only"],
    ["final", "same final only (rhyme)"],
    ["none", "no usable sound clue"],
  ];
  for (const [kind, label] of labels) {
    console.log(
      `${kind.padEnd(10)}  ${label.padEnd(49)}  ${String(report.totals[kind]).padStart(5)}  ${pct(report.totals[kind], total).padStart(6)}`,
    );
  }
  const strong = report.totals.exact + report.totals.syllable;
  console.log(
    `\nStrong clues (a pronounceable syllable): ${pct(strong, total)} of ${total.toLocaleString()} characters.`,
  );
  console.log(`No decomposition at all: ${report.atomic.toLocaleString()}.`);

  console.log("\nBand        Exact  Syllable  Initial  Final   None");
  for (const row of report.byBand) {
    console.log(
      `${BAND_LABELS[row.band].padEnd(10)}  ${pct(row.totals.exact, row.total).padStart(6)}  ${pct(row.totals.syllable, row.total).padStart(8)}  ${pct(row.totals.initial, row.total).padStart(7)}  ${pct(row.totals.final, row.total).padStart(6)}  ${pct(row.totals.none, row.total).padStart(5)}`,
    );
  }
  console.log("");
}

if (process.argv[1]?.includes("measure-phonetic-cues")) main();
