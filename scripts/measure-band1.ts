/**
 * Measure a band's teaching order against the material it must carry.
 *
 *   npx tsx scripts/measure-band1.ts                 # Band 1
 *   npx tsx scripts/measure-band1.ts --band 2        # Band 2
 *   npx tsx scripts/measure-band1.ts --band 2 --json /tmp/band2/before.json --md /tmp/band2/before.md
 *
 * Read-only: it never writes into `content/`. Three questions per unit:
 *
 *   1. How many of the unit's own authored dialogue lines are readable with
 *      the vocabulary taught in units 1..N (plus earlier bands), segmented by
 *      the repo's own minimum-cost segmenter (`lib/reading/segment.ts`)? A
 *      line is readable only when every word and character token is already
 *      met; character coverage is reported beside it because that is the
 *      lesson builder's looser rule.
 *   2. How many own practice items does `content/practice/units.json` contain,
 *      and how many are borrowed review lines from earlier units?
 *   3. Which tokens block the lines — words the dialogue needs before the
 *      syllabus teaches them — ranked by how many units they block, with the
 *      unit each token is taught in.
 *
 * The point is to make the sequencing defect visible as a number before
 * changing the order, then to re-run the same measurement after.
 *
 * This script is the diagnostic; the enforced version of the measurement is
 * `lib/content/band1-readability.test.ts`, which runs under `pnpm test`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildLexicon, contentTokens, segment, type Lexicon } from "../lib/reading/segment";

interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  band: number;
  unitId: string;
  frequency: number | null;
}

interface Unit {
  id: string;
  band: number;
  index: number;
  title: string;
  wordIds: string[];
}

interface Turn {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

interface Dialogue {
  unitId: string;
  turns: Turn[];
  names?: Array<{ hanzi: string }>;
}

interface PracticeUnit {
  unitId: string;
  band: number;
  index: number;
  ownItems: number;
  reviewItems: number;
  exercises: Array<{ originUnitId: string }>;
}

interface VocabOrder {
  entries: Array<{ hanzi: string; rank: number; count: number }>;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = path.join(ROOT, "content", "generated");

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

const args = process.argv.slice(2);
function argValue(flag: string): string | null {
  const index = args.indexOf(flag);
  return index >= 0 ? (args[index + 1] ?? null) : null;
}

const BAND = Number(argValue("--band") ?? "1");
if (!Number.isInteger(BAND) || BAND < 1) {
  console.error(`--band must be a positive integer, got ${argValue("--band")}`);
  process.exit(2);
}

const words = readJson<Word[]>(path.join(GENERATED, "words.json"));
const units = readJson<Unit[]>(path.join(GENERATED, "units.json"));
const practice = readJson<{ units: PracticeUnit[] }>(
  path.join(ROOT, "content", "practice", "units.json"),
);
const vocabOrder = readJson<VocabOrder>(path.join(GENERATED, "vocab-order.json"));
const dialoguePack = readJson<{ band: number; dialogues: Dialogue[] }>(
  path.join(ROOT, "content", "dialogues", `hsk${BAND}.json`),
);

const bandWords = words.filter((word) => word.band === BAND);
const bandUnits = units
  .filter((unit) => unit.band === BAND)
  .sort((a, b) => a.index - b.index);
const wordById = new Map(words.map((word) => [word.id, word] as const));
const dialogueByUnit = new Map(dialoguePack.dialogues.map((d) => [d.unitId, d] as const));
const practiceByUnit = new Map(practice.units.map((u) => [u.unitId, u] as const));
const rankByHanzi = new Map(vocabOrder.entries.map((e) => [e.hanzi, e] as const));

/**
 * Segment with the whole band's lexicon plus earlier bands, so a three-character
 * word is one token even before the learner has met it, and a Band-1 word like
 * 时候 is not split into 时 + 候 by a Band-2-only lexicon. Measuring with only
 * the met words would hide the blocker: 手机 would become 手 + 机 and look like
 * two unknown characters rather than one unknown word.
 */
const lexicon: Lexicon = buildLexicon(words.filter((word) => word.band <= BAND));

// ---------------------------------------------------------------------------
// Met-vocabulary snapshots
// ---------------------------------------------------------------------------

interface Met {
  words: Set<string>;
  characters: Set<string>;
}

function metThrough(index: number): Met {
  const snapshot: Met = { words: new Set(), characters: new Set() };
  for (const unit of units) {
    if (unit.band > BAND) continue;
    if (unit.band === BAND && unit.index > index) continue;
    for (const id of unit.wordIds) {
      const word = wordById.get(id);
      if (!word) continue;
      snapshot.words.add(word.hanzi);
      for (const char of word.hanzi) snapshot.characters.add(char);
    }
  }
  return snapshot;
}

interface UnknownToken {
  text: string;
  kind: "word" | "char";
}

function unknownIn(text: string, met: Met, names: ReadonlySet<string>): UnknownToken[] {
  const out: UnknownToken[] = [];
  // Names are not vocabulary: the segmenter tags them `name` and contentTokens
  // drops them, so 小明 does not make an otherwise perfect unit-1 line fail.
  for (const token of contentTokens(segment(text, lexicon, names))) {
    if (token.kind !== "word" && token.kind !== "char") continue;
    const known =
      token.kind === "word" ? met.words.has(token.text) : met.characters.has(token.text);
    if (!known) out.push({ text: token.text, kind: token.kind });
  }
  return out;
}

function characterClean(
  text: string,
  met: Met,
  names: ReadonlySet<string> = new Set<string>(),
): boolean {
  const nameChars = new Set<string>();
  for (const name of names) for (const char of name) nameChars.add(char);
  for (const char of text) {
    if (/[\u3400-\u9fff]/.test(char) && !met.characters.has(char) && !nameChars.has(char)) {
      return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Where a blocker is taught
// ---------------------------------------------------------------------------

/** Unit index where this exact word is taught, or the first unit sharing a character. */
function taughtAt(token: string): { unit: number; hanzi: string } | null {
  for (const unit of bandUnits) {
    for (const id of unit.wordIds) {
      const word = wordById.get(id);
      if (word?.hanzi === token) return { unit: unit.index, hanzi: word.hanzi };
    }
  }
  // A character that is not its own word: report the first word that contains it.
  for (const unit of bandUnits) {
    for (const id of unit.wordIds) {
      const word = wordById.get(id);
      if (word?.hanzi.includes(token)) return { unit: unit.index, hanzi: word.hanzi };
    }
  }
  return null;
}

function frequencyOf(token: string): { rank: number; count: number } | null {
  const hit = rankByHanzi.get(token);
  return hit ? { rank: hit.rank, count: hit.count } : null;
}

// ---------------------------------------------------------------------------
// Measure
// ---------------------------------------------------------------------------

interface UnitRow {
  unitId: string;
  index: number;
  title: string;
  words: string[];
  wordCount: number;
  lines: number;
  readableLines: number;
  readablePct: number;
  characterCleanLines: number;
  ownItems: number;
  reviewItems: number;
  blockerTokens: string[];
}

interface BlockerRow {
  token: string;
  kind: "word" | "char";
  unitsBlocked: number;
  firstUnit: number;
  taughtUnit: number | null;
  taughtAs: string | null;
  rank: number | null;
  count: number | null;
  units: number[];
}

const blockerMap = new Map<string, BlockerRow>();
const rows: UnitRow[] = [];

for (const unit of bandUnits) {
  const met = metThrough(unit.index);
  const dialogue = dialogueByUnit.get(unit.id);
  const turns = dialogue?.turns ?? [];
  const names = new Set<string>((dialogue?.names ?? []).map((name) => name.hanzi));
  let readable = 0;
  let charClean = 0;
  const blockers = new Set<string>();

  for (const turn of turns) {
    const unknown = unknownIn(turn.hanzi, met, names);
    if (unknown.length === 0) readable += 1;
    if (characterClean(turn.hanzi, met, names)) charClean += 1;
    for (const token of unknown) {
      blockers.add(token.text);
      const existing = blockerMap.get(token.text);
      if (existing) {
        if (!existing.units.includes(unit.index)) {
          existing.units.push(unit.index);
          existing.unitsBlocked += 1;
        }
      } else {
        const taught = taughtAt(token.text);
        const frequency = frequencyOf(token.text);
        blockerMap.set(token.text, {
          token: token.text,
          kind: token.kind,
          unitsBlocked: 1,
          firstUnit: unit.index,
          taughtUnit: taught?.unit ?? null,
          taughtAs: taught?.hanzi ?? null,
          rank: frequency?.rank ?? null,
          count: frequency?.count ?? null,
          units: [unit.index],
        });
      }
    }
  }

  const unitWords = unit.wordIds
    .map((id) => wordById.get(id))
    .filter((word): word is Word => Boolean(word));
  const entry = practiceByUnit.get(unit.id);

  rows.push({
    unitId: unit.id,
    index: unit.index,
    title: unit.title,
    words: unitWords.map((word) => word.hanzi),
    wordCount: unitWords.length,
    lines: turns.length,
    readableLines: readable,
    readablePct: turns.length === 0 ? 0 : (readable / turns.length) * 100,
    characterCleanLines: charClean,
    ownItems: entry?.ownItems ?? 0,
    reviewItems: entry?.reviewItems ?? 0,
    blockerTokens: [...blockers],
  });
}

const blockers = [...blockerMap.values()].sort(
  (a, b) =>
    b.unitsBlocked - a.unitsBlocked ||
    (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY) ||
    a.token.localeCompare(b.token),
);

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const wordSet = new Set(bandWords.map((word) => word.hanzi));
const perUnitWordCounts = rows.map((row) => row.wordCount);
const thinnest = rows.filter((row) => row.ownItems < 3);
const worstReadability = [...rows].sort((a, b) => a.readablePct - b.readablePct).slice(0, 8);
const totalOwnable = rows.reduce((sum, row) => sum + row.ownItems, 0);
const totalReview = rows.reduce((sum, row) => sum + row.reviewItems, 0);
const meanReadablePct = rows.reduce((sum, row) => sum + row.readablePct, 0) / rows.length;

function pad(value: string, width: number): string {
  return value.padEnd(width);
}

const unitTable = [
  ["unit", "words", "dialogue", "readable", "char-ok", "own", "review", "blockers"],
  ...rows.map((row) => [
    row.unitId,
    String(row.wordCount),
    String(row.lines),
    `${row.readableLines}/${row.lines} (${row.readablePct.toFixed(0)}%)`,
    `${row.characterCleanLines}/${row.lines}`,
    String(row.ownItems),
    String(row.reviewItems),
    row.blockerTokens.length === 0 ? "-" : row.blockerTokens.join(" "),
  ]),
];

const widths = unitTable[0].map((_, column) =>
  Math.max(...unitTable.map((row) => (row[column] ?? "").length)),
);

const tableText = unitTable
  .map((row) => row.map((cell, column) => pad(cell ?? "", widths[column]!)).join("  "))
  .join("\n");

const blockerTable = [
  ["blocker", "kind", "units", "first", "taught", "rank", "count"],
  ...blockers.slice(0, 40).map((blocker) => [
    blocker.token,
    blocker.kind,
    `${blocker.unitsBlocked} (u${blocker.units.join(",u")})`,
    `u${blocker.firstUnit}`,
    blocker.taughtUnit === null
      ? "-"
      : `u${blocker.taughtUnit}${blocker.taughtAs && blocker.taughtAs !== blocker.token ? ` (${blocker.taughtAs})` : ""}`,
    blocker.rank === null ? "-" : String(blocker.rank),
    blocker.count === null ? "-" : String(blocker.count),
  ]),
];

const blockerWidths = blockerTable[0].map((_, column) =>
  Math.max(...blockerTable.map((row) => (row[column] ?? "").length)),
);
const blockerText = blockerTable
  .map((row) => row.map((cell, column) => pad(cell ?? "", blockerWidths[column]!)).join("  "))
  .join("\n");

const summary = {
  band: BAND,
  units: rows.length,
  words: bandWords.length,
  distinctWordSet: wordSet.size,
  perUnitWordCounts,
  totalOwnItems: totalOwnable,
  totalReviewItems: totalReview,
  unitsUnderThreeOwnItems: thinnest.map((row) => row.unitId),
  meanReadablePct,
  worstReadability: worstReadability.map((row) => ({
    unitId: row.unitId,
    readablePct: row.readablePct,
  })),
  rows,
  blockers,
};

const jsonOut = argValue("--json");
const mdOut = argValue("--md");

const markdown = [
  `# Band ${BAND} sequencing measurement`,
  "",
  `Units: ${rows.length} · words: ${bandWords.length} (distinct ${wordSet.size}) · own practice items: ${totalOwnable} · borrowed review items: ${totalReview}`,
  `Mean own-dialogue readability: ${meanReadablePct.toFixed(1)}% · units under 3 own practice items: ${thinnest.length ? thinnest.map((row) => row.unitId).join(", ") : "none"}`,
  "",
  "## Per unit",
  "",
  "```",
  tableText,
  "```",
  "",
  "## Blockers, ranked",
  "",
  "```",
  blockerText,
  "```",
  "",
].join("\n");

if (jsonOut) {
  fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
  fs.writeFileSync(jsonOut, `${JSON.stringify(summary, null, 2)}\n`);
}
if (mdOut) {
  fs.mkdirSync(path.dirname(mdOut), { recursive: true });
  fs.writeFileSync(mdOut, markdown);
}

console.log(markdown);
