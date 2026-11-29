/**
 * Band sequencing harness.
 *
 * `scripts/measure-band1.ts` was the diagnostic for the Band 1 and Band 2
 * resequencing: it measures a band's teaching order against the material it
 * must carry. This module is the same measurement as a function, so any band
 * can be measured and the result can be asserted in `pnpm test` instead of
 * living in a script nobody runs.
 *
 * Three questions per unit, the same three the script asks:
 *
 *   1. How many of the unit's own authored dialogue turns are readable with
 *      the vocabulary taught in units 1..N (plus earlier bands), segmented by
 *      the repo's own minimum-cost segmenter (`lib/reading/segment.ts`)? A turn
 *      counts only when every word and character token is already met.
 *   2. How many own practice items does `content/practice/units.json` contain,
 *      and how many are borrowed review lines from earlier units?
 *   3. Which tokens are used before the band teaches them, and which unit
 *      teaches each one — the forward references that make a unit's own
 *      dialogue unreadable to the learner sitting in it.
 *
 * The band id is the only input. Bands 1 and 2 are the calibration: the same
 * function reproduces their measured numbers (100% and 99.2%), which is how a
 * later reader knows the harness has not drifted.
 */

import hsk1 from "@/content/dialogues/hsk1.json";
import hsk2 from "@/content/dialogues/hsk2.json";
import hsk3 from "@/content/dialogues/hsk3.json";
import hsk4 from "@/content/dialogues/hsk4.json";
import hsk5 from "@/content/dialogues/hsk5.json";
import hsk6 from "@/content/dialogues/hsk6.json";
import hsk7 from "@/content/dialogues/hsk7.json";
import unitsJson from "@/content/generated/units.json";
import wordsJson from "@/content/generated/words.json";
import practiceJson from "@/content/practice/units.json";
import { measureCoverage, type KnownVocabulary } from "@/lib/reading/coverage";
import { buildLexicon, segment, type Lexicon } from "@/lib/reading/segment";

interface WordRow {
  id: string;
  hanzi: string;
  band: number;
  /** Homograph senses: 花 (to spend) and 花 (flower) are two rows. */
  sense?: number;
  frequency?: number | null;
}

interface UnitRow {
  id: string;
  band: number;
  index: number;
  wordIds: string[];
}

interface DialogueTurn {
  hanzi: string;
}

interface DialogueRow {
  unitId: string;
  turns: DialogueTurn[];
  names?: Array<{ hanzi: string }>;
}

interface DialoguePack {
  band: number;
  dialogues: DialogueRow[];
}

interface PracticeRow {
  unitId: string;
  band: number;
  ownItems: number;
  reviewItems: number;
}

const WORDS = wordsJson as WordRow[];
const UNITS = unitsJson as UnitRow[];
const PRACTICE_BY_UNIT = new Map(
  (practiceJson as { units: PracticeRow[] }).units.map((row) => [row.unitId, row] as const),
);
const WORD_BY_ID = new Map(WORDS.map((word) => [word.id, word] as const));

const DIALOGUE_PACKS: Readonly<Record<number, DialoguePack>> = {
  1: hsk1 as unknown as DialoguePack,
  2: hsk2 as unknown as DialoguePack,
  3: hsk3 as unknown as DialoguePack,
  4: hsk4 as unknown as DialoguePack,
  5: hsk5 as unknown as DialoguePack,
  6: hsk6 as unknown as DialoguePack,
  7: hsk7 as unknown as DialoguePack,
};

/** The bar a unit's own dialogue is held to: material it can already read. */
export const MET_READABLE_BAR = 90;

/** Percentages come from 4–8 turn dialogues, so allow for float representation. */
const PCT_EPSILON = 0.01;

export interface TaughtAt {
  /** Unit index in this band. */
  index: number;
  /** The word that teaches this token (the token itself, or a word containing it). */
  as: string;
  /** False when the teaching unit is this unit: the word debuts here. */
  ahead: boolean;
}

export interface ForwardReference {
  token: string;
  kind: "word" | "char";
  /** Where this band teaches it, or null when it never does (a gap or a later band). */
  taught: TaughtAt | null;
  /** Units between now and the teaching unit; null when never taught. */
  distance: number | null;
}

export interface UnitSequencing {
  unitId: string;
  index: number;
  /** Words the unit introduces. */
  words: number;
  turns: number;
  /** Turns with no unknown token at all. */
  readable: number;
  /** readable / turns, as a percentage (0 when the unit has no dialogue). */
  readablePct: number;
  /** Practice items from this unit's own dialogue or grammar examples. */
  ownItems: number;
  /** Practice items borrowed from an earlier unit. */
  reviewItems: number;
  /** Distinct tokens used before this band teaches them, with their teaching unit. */
  forwardReferences: ForwardReference[];
  /** Distinct unknown tokens this band never teaches (character gaps, later bands). */
  neverTaught: ForwardReference[];
}

export interface BandSequencing {
  band: number;
  units: UnitSequencing[];
  words: number;
  /** Units with authored dialogue material. */
  measuredUnits: number;
  meanReadablePct: number;
  unitsBelowBar: number;
  worst: { unitId: string; readablePct: number } | null;
  /** Distinct (unit, token) pairs where the token is taught later in the band. */
  totalForwardReferences: number;
  /** Dialogue turns that contain at least one forward reference. */
  turnsWithForwardReferences: number;
  totalOwnItems: number;
  totalReviewItems: number;
}

function unitsOf(band: number): UnitRow[] {
  return UNITS.filter((unit) => unit.band === band).sort((a, b) => a.index - b.index);
}

function dialogueOf(band: number, unitId: string): DialogueRow | undefined {
  return DIALOGUE_PACKS[band]?.dialogues.find((dialogue) => dialogue.unitId === unitId);
}

/** Everything taught in this band up to and including `index`, plus earlier bands. */
function metVocabulary(band: number, index: number): KnownVocabulary {
  const words = new Set<string>();
  const characters = new Set<string>();
  for (const unit of UNITS) {
    if (unit.band > band) continue;
    if (unit.band === band && unit.index > index) continue;
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (!word) continue;
      words.add(word.hanzi);
      for (const character of word.hanzi) characters.add(character);
    }
  }
  return { words, characters };
}

function kindOf(token: string, lexicon: Lexicon): "word" | "char" {
  // `segment` labels a token `word` exactly when the lexicon contains it.
  return lexicon.words.has(token) ? "word" : "char";
}

function taughtInBand(band: number, token: string, unitIndex: number): TaughtAt | null {
  const bandUnits = unitsOf(band);
  for (const unit of bandUnits) {
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (word?.hanzi === token) {
        return { index: unit.index, as: word.hanzi, ahead: unit.index > unitIndex };
      }
    }
  }
  // A character that is not its own word: report the first word containing it.
  for (const unit of bandUnits) {
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (word?.hanzi.includes(token)) {
        return { index: unit.index, as: word.hanzi, ahead: unit.index > unitIndex };
      }
    }
  }
  return null;
}

/**
 * Measure one band's teaching order.
 *
 * Call it with `1`, `2` or `3` for the authored bands; any band with a dialogue
 * pack works. The function is read-only: it never writes content.
 */
export function measureBandSequencing(band: number): BandSequencing {
  const lexicon = buildLexicon(WORDS.filter((word) => word.band <= band));
  const units = unitsOf(band);
  const rows: UnitSequencing[] = [];
  let turnsWithForwardReferences = 0;

  for (const unit of units) {
    const dialogue = dialogueOf(band, unit.id);
    const turns = dialogue?.turns ?? [];
    const names = new Set((dialogue?.names ?? []).map((name) => name.hanzi));
    const known = metVocabulary(band, unit.index);
    const captured = new Map<string, ForwardReference>();
    let readable = 0;

    for (const turn of turns) {
      const coverage = measureCoverage(segment(turn.hanzi, lexicon, names), known);
      if (coverage.unknown.length === 0) {
        readable += 1;
        continue;
      }
      let hasForward = false;
      for (const token of coverage.unknown) {
        if (captured.has(token.text)) {
          const existing = captured.get(token.text)!;
          if (existing.taught?.ahead) hasForward = true;
          continue;
        }
        const taught = taughtInBand(band, token.text, unit.index);
        const reference: ForwardReference = {
          token: token.text,
          kind: kindOf(token.text, lexicon),
          taught,
          distance: taught ? taught.index - unit.index : null,
        };
        captured.set(token.text, reference);
        if (taught?.ahead) hasForward = true;
      }
      if (hasForward) turnsWithForwardReferences += 1;
    }

    const all = [...captured.values()];
    const forward = all.filter((reference) => reference.taught?.ahead);
    const never = all.filter((reference) => !reference.taught);
    const practice = PRACTICE_BY_UNIT.get(unit.id);

    rows.push({
      unitId: unit.id,
      index: unit.index,
      words: unit.wordIds.length,
      turns: turns.length,
      readable,
      readablePct: turns.length === 0 ? 0 : (readable / turns.length) * 100,
      ownItems: practice?.ownItems ?? 0,
      reviewItems: practice?.reviewItems ?? 0,
      forwardReferences: forward,
      neverTaught: never,
    });
  }

  const measured = rows.filter((row) => row.turns > 0);
  const mean = measured.length === 0
    ? 0
    : measured.reduce((sum, row) => sum + row.readablePct, 0) / measured.length;
  const worst = [...measured].sort((a, b) => a.readablePct - b.readablePct)[0] ?? null;

  return {
    band,
    units: rows,
    words: WORDS.filter((word) => word.band === band).length,
    measuredUnits: measured.length,
    meanReadablePct: mean,
    unitsBelowBar: measured.filter((row) => row.readablePct + PCT_EPSILON < MET_READABLE_BAR).length,
    worst: worst ? { unitId: worst.unitId, readablePct: worst.readablePct } : null,
    totalForwardReferences: rows.reduce((sum, row) => sum + row.forwardReferences.length, 0),
    turnsWithForwardReferences,
    totalOwnItems: rows.reduce((sum, row) => sum + row.ownItems, 0),
    totalReviewItems: rows.reduce((sum, row) => sum + row.reviewItems, 0),
  };
}

function pad(value: string, width: number): string {
  return value.padEnd(width);
}

function describeReference(reference: ForwardReference): string {
  if (!reference.taught) return `${reference.token} (${reference.kind}, never taught in this band)`;
  if (!reference.taught.ahead) return `${reference.token} (${reference.kind}, introduced here)`;
  return `${reference.token} (${reference.kind}, unit ${reference.taught.index} as ${reference.taught.as})`;
}

/** One band as a per-unit table, the shape the measurement scripts print. */
export function formatBandSequencing(band: BandSequencing): string {
  const header = ["unit", "words", "turns", "readable", "own", "review", "forward refs"];
  const table = [
    header,
    ...band.units.map((row) => [
      row.unitId,
      String(row.words),
      String(row.turns),
      row.turns === 0 ? "-" : `${row.readable}/${row.turns} (${row.readablePct.toFixed(0)}%)`,
      String(row.ownItems),
      String(row.reviewItems),
      row.forwardReferences.length === 0
        ? row.neverTaught.length === 0
          ? "-"
          : `0 + ${row.neverTaught.map(describeReference).join("; ")}`
        : `${row.forwardReferences.length}: ${row.forwardReferences.map(describeReference).join("; ")}`,
    ]),
  ];
  const widths = header.map((_, column) =>
    Math.max(...table.map((row) => (row[column] ?? "").length)),
  );
  const lines = table.map((row) =>
    row.map((cell, column) => pad(cell ?? "", widths[column]!)).join("  "),
  );
  const worst = band.worst
    ? `${band.worst.unitId} at ${band.worst.readablePct.toFixed(1)}%`
    : "none";
  return [
    `Band ${band.band}: ${band.units.length} units · ${band.words} words · ${band.measuredUnits} with dialogue`,
    `mean readable ${band.meanReadablePct.toFixed(1)}% · units below ${MET_READABLE_BAR}%: ${band.unitsBelowBar} · worst ${worst}`,
    `forward references ${band.totalForwardReferences} across ${band.turnsWithForwardReferences} turns · own practice ${band.totalOwnItems} · borrowed review ${band.totalReviewItems}`,
    "",
    ...lines,
  ].join("\n");
}

/** Every band that has authored vocabulary, as one table — the comparison the report needs. */
export function formatBandComparison(bands: ReadonlyArray<number>): string {
  const header = ["band", "units", "words", "mean", "<90%", "worst", "forward", "own", "review"];
  const reports = bands.map(measureBandSequencing);
  const table = [
    header,
    ...reports.map((report) => [
      String(report.band),
      String(report.units.length),
      String(report.words),
      `${report.meanReadablePct.toFixed(1)}%`,
      String(report.unitsBelowBar),
      report.worst ? `${report.worst.unitId} ${report.worst.readablePct.toFixed(0)}%` : "-",
      String(report.totalForwardReferences),
      String(report.totalOwnItems),
      String(report.totalReviewItems),
    ]),
  ];
  const widths = header.map((_, column) =>
    Math.max(...table.map((row) => (row[column] ?? "").length)),
  );
  return table
    .map((row) => row.map((cell, column) => pad(cell ?? "", widths[column]!)).join("  "))
    .join("\n");
}
