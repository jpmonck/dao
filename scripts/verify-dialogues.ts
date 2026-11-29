import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Verify the authored mini-dialogues.
 *
 *   npx tsx scripts/verify-dialogues.ts
 *
 * Every pack in content/dialogues is verified. For every covered unit:
 *   - exactly one dialogue, alternating A/B speakers
 *   - non-empty hanzi / pinyin / English on every turn
 *   - pinyin has tone marks (no ASCII digits) and one syllable per hanzi
 *   - every hanzi run can be segmented using only vocabulary from this
 *     unit and earlier units (plus words in their grammar examples)
 *   - targetWords really come from the unit's own word list
 *   - at least one turn is not a question-answer pair
 *   - the dialogue stays within the per-band hanzi budget
 *
 * Turn count and length budgets scale with band, because a band 7 exchange is
 * legitimately longer than a band 1 greeting.
 *
 * Exit code 1 on any violation, 0 otherwise.
 */

interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  band: number;
  unitId: string;
}

interface Unit {
  id: string;
  band: number;
  index: number;
  wordIds: string[];
  grammarIds: string[];
}

interface GrammarExample {
  zh: string;
  en: string | null;
}

interface GrammarPoint {
  id: string;
  examples: GrammarExample[];
}

interface Turn {
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
}

interface Dialogue {
  unitId: string;
  title: string;
  setting: string;
  turns: Turn[];
  targetWords: string[];
  names?: Array<{ hanzi: string; pinyin: string; en: string }>;
  notes: string | null;
}

interface DialogueFile {
  band: number;
  dialogues: Dialogue[];
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = path.join(ROOT, "content", "generated");
const DIALOGUES_DIR = path.join(ROOT, "content", "dialogues");

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

const words = readJson<Word[]>(path.join(GENERATED, "words.json"));
const units = readJson<Unit[]>(path.join(GENERATED, "units.json"));
const grammar = readJson<GrammarPoint[]>(path.join(GENERATED, "grammar.json"));
// Every dialogue pack present on disk is verified. Adding a band means adding a
// file; there is deliberately no hard-coded band list to forget to update.
const dialogueFiles = fs
  .readdirSync(DIALOGUES_DIR)
  .filter((file) => /^hsk\d+\.json$/.test(file))
  .sort()
  .map((file) => readJson<DialogueFile>(path.join(DIALOGUES_DIR, file)));

const wordById = new Map(words.map((word) => [word.id, word] as const));
const unitById = new Map(units.map((unit) => [unit.id, unit] as const));
const grammarById = new Map(grammar.map((point) => [point.id, point] as const));
const fullDictionary = new Set(words.map((word) => word.hanzi));
const maxWordLength = Math.max(1, ...words.map((word) => [...word.hanzi].length));

const HAN_CHAR = /\p{Script=Han}/u;
const PINYIN_PUNCT = /[，。！？、；：,.!?;:""''（）()…—]/g;
const QUESTION_MARKERS = /[?？]|吗|呢|什么|谁|哪|怎么|多少|几|为什么/;

function hanCount(text: string): number {
  return [...text].filter((char) => HAN_CHAR.test(char)).length;
}

function pinyinSyllables(text: string): string[] {
  return text
    .replace(PINYIN_PUNCT, " ")
    .replace(/[’']/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function hanRuns(text: string): string[] {
  return text.match(/\p{Script=Han}+/gu) ?? [];
}

function maxMatch(run: string, dictionary: Set<string>): string[] {
  const chars = [...run];
  const tokens: string[] = [];
  let index = 0;
  while (index < chars.length) {
    let matched = "";
    const remaining = chars.length - index;
    for (let length = Math.min(maxWordLength, remaining); length >= 1; length--) {
      const candidate = chars.slice(index, index + length).join("");
      if (dictionary.has(candidate)) {
        matched = candidate;
        break;
      }
    }
    if (matched) {
      tokens.push(matched);
      index += [...matched].length;
    } else {
      tokens.push(chars[index]);
      index += 1;
    }
  }
  return tokens;
}

function allowedWordsFor(unit: Unit): Set<string> {
  const allowed = new Set<string>();
  const eligible = units.filter(
    (candidate) =>
      candidate.band < unit.band ||
      (candidate.band === unit.band && candidate.index <= unit.index),
  );

  for (const candidate of eligible) {
    for (const wordId of candidate.wordIds) {
      const word = wordById.get(wordId);
      if (word) allowed.add(word.hanzi);
    }
  }

  for (const candidate of eligible) {
    for (const grammarId of candidate.grammarIds) {
      const point = grammarById.get(grammarId);
      if (!point) continue;
      for (const example of point.examples) {
        for (const run of hanRuns(example.zh)) {
          for (const token of maxMatch(run, fullDictionary)) {
            allowed.add(token);
          }
        }
      }
    }
  }

  return allowed;
}

function singleCharAllowlist(allowed: Set<string>): Set<string> {
  const singles = new Set<string>();
  for (const word of allowed) {
    if ([...word].length === 1) singles.add(word);
  }
  return singles;
}

function canSegment(run: string, dictionary: Set<string>): boolean {
  const chars = [...run];
  const reachable = new Array<boolean>(chars.length + 1).fill(false);
  reachable[0] = true;
  for (let start = 0; start < chars.length; start++) {
    if (!reachable[start]) continue;
    for (let end = start + 1; end <= chars.length; end++) {
      if (dictionary.has(chars.slice(start, end).join(""))) {
        reachable[end] = true;
      }
    }
  }
  return reachable[chars.length];
}

const failures: string[] = [];
const byUnit = new Map<string, Dialogue>();

for (const file of dialogueFiles) {
  if (![1, 2, 3, 4, 5, 6, 7].includes(file.band)) {
    failures.push(`dialogue file declares unsupported band ${file.band}`);
  }
  for (const dialogue of file.dialogues) {
    const unit = unitById.get(dialogue.unitId);
    if (!unit) {
      failures.push(`${dialogue.unitId}: dialogue for an unknown unit`);
      continue;
    }
    if (unit.band !== file.band) {
      failures.push(
        `${dialogue.unitId}: stored in band ${file.band} file but the unit is band ${unit.band}`,
      );
    }
    const existing = byUnit.get(dialogue.unitId);
    if (existing) {
      failures.push(`${dialogue.unitId}: more than one dialogue`);
    } else {
      byUnit.set(dialogue.unitId, dialogue);
    }
  }
}

const expectedUnits = units
  .filter((unit) => dialogueFiles.some((file) => file.band === unit.band))
  .sort((a, b) => a.band - b.band || a.index - b.index);

interface Row {
  unitId: string;
  band: number;
  turns: number;
  targets: number;
  words: string;
  unmatched: string[];
}

/**
 * How much of a unit's own vocabulary the dialogue actually puts in a sentence.
 *
 * Measured on the day it was added, so these are floors, not goals: the number
 * for a unit may only go up. A 140-word band 7 unit cannot fit its list into a
 * six-turn exchange, which is why the floor falls with band; what it stops is
 * the regression to zero, where a unit teaches fifteen words and the dialogue
 * uses three of them.
 */
const COVERAGE_FLOOR: Record<number, number> = {
  1: 0.2,
  2: 0.1,
  3: 0.12,
  4: 0.075,
  5: 0.046875,
  6: 0.041666666666666664,
  7: 0.02142857142857143,
};

const rows: Row[] = [];
let totalTurns = 0;

for (const unit of expectedUnits) {
  const dialogue = byUnit.get(unit.id);
  if (!dialogue) {
    failures.push(`${unit.id}: missing dialogue`);
    rows.push({ unitId: unit.id, band: unit.band, turns: 0, targets: 0, words: "-", unmatched: [] });
    continue;
  }

  const unitWordIds = new Set(
    unit.wordIds
      .map((id) => wordById.get(id)?.hanzi)
      .filter((hanzi): hanzi is string => Boolean(hanzi)),
  );
  const allowed = allowedWordsFor(unit);
  const segmentDictionary = new Set([...allowed, ...singleCharAllowlist(allowed)]);
  // Proper nouns are declared on the dialogue because HSK word lists leave them
  // out: without this a line with 小明 fails as an unknown word the learner is
  // expected to have studied.
  for (const name of dialogue.names ?? []) {
    if (name?.hanzi) segmentDictionary.add(name.hanzi);
  }
  const allHanzi = dialogue.turns.map((turn) => turn.hanzi).join("");
  const unmatched: string[] = [];

  if (!dialogue.title.trim()) failures.push(`${unit.id}: empty title`);
  if (!dialogue.setting.trim()) failures.push(`${unit.id}: empty setting`);
  if (dialogue.notes !== null && typeof dialogue.notes !== "string") {
    failures.push(`${unit.id}: notes must be a string or null`);
  }
  if (!Array.isArray(dialogue.targetWords)) {
    failures.push(`${unit.id}: targetWords must be an array`);
  }

  // Turn and length budgets scale with band: a band 1 greeting and a band 7
  // negotiation are not the same shape.
  const minTurns = 4;
  const maxTurns = unit.band <= 2 ? 6 : unit.band <= 4 ? 7 : 8;
  const maxHanzi = unit.band <= 2 ? 70 : unit.band <= 4 ? 90 : unit.band <= 5 ? 110 : 130;

  if (dialogue.turns.length < minTurns || dialogue.turns.length > maxTurns) {
    failures.push(
      `${unit.id}: ${dialogue.turns.length} turns (expected ${minTurns}–${maxTurns})`,
    );
  }

  dialogue.turns.forEach((turn, index) => {
    const label = `${unit.id} turn ${index + 1}`;
    if (turn.speaker !== "A" && turn.speaker !== "B") {
      failures.push(`${label}: speaker must be "A" or "B"`);
    }
    if (index === 0 && turn.speaker !== "A") {
      failures.push(`${label}: first speaker must be "A"`);
    }
    if (index > 0 && turn.speaker === dialogue.turns[index - 1].speaker) {
      failures.push(`${label}: speakers must alternate`);
    }
    if (!turn.hanzi.trim()) failures.push(`${label}: empty hanzi`);
    if (!turn.pinyin.trim()) failures.push(`${label}: empty pinyin`);
    if (!turn.en.trim()) failures.push(`${label}: empty English`);
    if (/[0-9]/.test(turn.pinyin)) {
      failures.push(`${label}: pinyin contains ASCII digits`);
    }

    const expectedSyllables = hanCount(turn.hanzi);
    const actualSyllables = pinyinSyllables(turn.pinyin).length;
    if (expectedSyllables !== actualSyllables) {
      failures.push(
        `${label}: ${expectedSyllables} hanzi but ${actualSyllables} pinyin syllables — "${turn.hanzi}" / "${turn.pinyin}"`,
      );
    }

    for (const run of hanRuns(turn.hanzi)) {
      if (!canSegment(run, segmentDictionary)) {
        unmatched.push(run);
        failures.push(`${label}: unmatched run "${run}" — "${turn.hanzi}"`);
      }
    }
  });

  if (!dialogue.turns.some((turn) => !QUESTION_MARKERS.test(turn.hanzi))) {
    failures.push(
      `${unit.id}: every turn is a question; at least one turn must not be a question-answer pair`,
    );
  }

  const totalHanzi = hanCount(allHanzi);
  if (totalHanzi > maxHanzi) {
    failures.push(`${unit.id}: ${totalHanzi} hanzi (maximum is ${maxHanzi})`);
  }

  const seenTargets = new Set<string>();
  for (const target of dialogue.targetWords) {
    if (seenTargets.has(target)) {
      failures.push(`${unit.id}: duplicate target word "${target}"`);
    }
    seenTargets.add(target);
    if (!unitWordIds.has(target)) {
      failures.push(`${unit.id}: target word "${target}" is not introduced in this unit`);
    } else if (!allHanzi.includes(target)) {
      failures.push(`${unit.id}: target word "${target}" does not appear in the dialogue`);
    }
  }
  if (dialogue.targetWords.length === 0) {
    failures.push(`${unit.id}: targetWords is empty`);
  }

  totalTurns += dialogue.turns.length;

  const usedWords = [...unitWordIds].filter((hanzi) => allHanzi.includes(hanzi));
  const coverage = unitWordIds.size === 0 ? 1 : usedWords.length / unitWordIds.size;
  const floor = COVERAGE_FLOOR[unit.band];
  if (floor !== undefined && coverage < floor) {
    failures.push(
      `${unit.id}: dialogue uses ${usedWords.length}/${unitWordIds.size} unit words (${Math.round(
        coverage * 100,
      )}%), below the band ${unit.band} floor of ${Math.round(floor * 100)}%`,
    );
  }

  rows.push({
    unitId: unit.id,
    band: unit.band,
    turns: dialogue.turns.length,
    targets: dialogue.targetWords.length,
    words: `${usedWords.length}/${unitWordIds.size}`,
    unmatched,
  });
}

const header = ["unit", "turns", "targets", "words", "unmatched"];
const widths = [
  Math.max(header[0].length, ...rows.map((row) => row.unitId.length)),
  Math.max(header[1].length, 5),
  Math.max(header[2].length, 7),
  Math.max(header[3].length, 5),
  Math.max(header[4].length, 9),
];

function formatRow(cells: string[]): string {
  return cells.map((cell, index) => cell.padEnd(widths[index])).join("  ");
}

console.log(formatRow(header));
console.log(formatRow(widths.map((width) => "-".repeat(width))));
for (const row of rows) {
  console.log(
    formatRow([
      row.unitId,
      String(row.turns),
      String(row.targets),
      row.words,
      row.unmatched.length > 0 ? row.unmatched.join(",") : "-",
    ]),
  );
}

console.log(
  `\n${rows.filter((row) => row.turns > 0).length} dialogues, ${totalTurns} turns checked.`,
);

if (failures.length > 0) {
  console.error(`\n${failures.length} violation(s):`);
  for (const failure of failures) {
    console.error(`  - ${failure}`);
  }
  process.exit(1);
}

console.log("All dialogue checks passed.");
