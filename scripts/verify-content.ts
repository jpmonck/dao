import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  BAND_LABELS,
  HSK_BANDS,
  type CharacterEntry,
  type GrammarPoint,
  type SpineManifest,
  type Task,
  type Topic,
  type Unit,
  type Word,
} from "../content/schema";
import { validateSpine, type SpinePacks } from "../lib/content/validate";

/**
 * Verify the generated HSK spine.
 *
 *   npx tsx scripts/verify-content.ts
 *   npx tsx scripts/verify-content.ts --json
 *   npx tsx scripts/verify-content.ts --strict
 *
 * Exits 1 on errors, or on warnings when --strict is passed.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GENERATED = path.join(ROOT, "content", "generated");

function readPack<T>(name: string): T {
  const file = path.join(GENERATED, `${name}.json`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const strict = args.includes("--strict");

const packs: SpinePacks = {
  words: readPack<Word[]>("words"),
  characters: readPack<CharacterEntry[]>("characters"),
  grammar: readPack<GrammarPoint[]>("grammar"),
  tasks: readPack<Task[]>("tasks"),
  topics: readPack<Topic[]>("topics"),
  units: readPack<Unit[]>("units"),
  manifest: readPack<SpineManifest>("manifest"),
};

const report = validateSpine(packs);
const failed = report.errors.length > 0 || (strict && report.warnings.length > 0);

const counts = {
  words: packs.words.length,
  characters: packs.characters.length,
  writingCharacters: packs.characters.filter((character) => character.writing).length,
  grammar: packs.grammar.length,
  tasks: packs.tasks.length,
  topics: packs.topics.length,
  units: packs.units.length,
};

const bands = HSK_BANDS.map((band) => ({
  band,
  label: BAND_LABELS[band],
  words: packs.words.filter((word) => word.band === band).length,
  units: packs.units.filter((unit) => unit.band === band).length,
  grammar: packs.grammar.filter((point) => point.band === band).length,
}));

if (asJson) {
  console.log(
    JSON.stringify(
      {
        ok: !failed,
        strict,
        syllabus: packs.manifest?.syllabus ?? null,
        generatedAt: packs.manifest?.generatedAt ?? null,
        counts,
        byBand: bands,
        errors: report.errors,
        warnings: report.warnings,
      },
      null,
      2,
    ),
  );
  process.exit(failed ? 1 : 0);
}

const num = (value: number): string => value.toLocaleString("en-US");

const lines: string[] = [];
lines.push("HSK spine content verification");
if (packs.manifest?.syllabus) lines.push(`Syllabus:  ${packs.manifest.syllabus}`);
if (packs.manifest?.generatedAt) lines.push(`Generated: ${packs.manifest.generatedAt}`);
lines.push("");

lines.push("Counts");
lines.push(`  words              ${num(counts.words).padStart(9)}`);
lines.push(
  `  characters         ${num(counts.characters).padStart(9)}  (${num(counts.writingCharacters)} writing)`,
);
lines.push(`  grammar            ${num(counts.grammar).padStart(9)}`);
lines.push(`  tasks              ${num(counts.tasks).padStart(9)}`);
lines.push(`  topics             ${num(counts.topics).padStart(9)}`);
lines.push(`  units              ${num(counts.units).padStart(9)}`);
lines.push("");

lines.push("Per band            words    units  grammar");
for (const row of bands) {
  lines.push(
    `${row.label.padEnd(12)}${num(row.words).padStart(13)}${num(row.units).padStart(9)}${num(row.grammar).padStart(9)}`,
  );
}
lines.push("");

lines.push(`ERRORS (${report.errors.length})`);
if (report.errors.length === 0) {
  lines.push("  none");
} else {
  for (const error of report.errors) lines.push(`  - ${error}`);
}
lines.push("");

lines.push(`WARNINGS (${report.warnings.length})${strict ? " [strict]" : ""}`);
if (report.warnings.length === 0) {
  lines.push("  none");
} else {
  for (const warning of report.warnings) lines.push(`  - ${warning}`);
}

lines.push("");
lines.push(failed ? "FAILED" : "OK");

console.log(lines.join("\n"));
process.exit(failed ? 1 : 0);
