/**
 * Build `content/practice/units.json`.
 *
 * Standalone on purpose: the spine and vocabulary build scripts belong to
 * other workers, and unit practice is a read-only projection of content that
 * already exists (dialogues, grammar examples, the word list). Run with
 *
 *   pnpm practice:build
 *
 * The output is deterministic. Sources are sliced from authored dialogues and
 * grammar examples; no sentence is invented and no request-time randomness is
 * involved.
 */

import fs from "node:fs";
import path from "node:path";

import {
  getGrammarForUnit,
  getUnits,
  getWordsForUnit,
  getWordsTaughtBefore,
} from "@/lib/content/load";
import { getDialogue } from "@/lib/content/dialogues";
import type { DialogueInput } from "@/lib/content/dialogues";
import { PRACTICE_VERSION, buildUnitPractice } from "@/lib/drills/practice";

const OUT = path.join(process.cwd(), "content", "practice", "units.json");
const REVIEW_LOOKBACK = 24;

function main(): void {
  const units = [...getUnits()].sort(
    (a, b) => a.band - b.band || a.index - b.index,
  );

  const dialogues = new Map<string, DialogueInput | null>(
    units.map((unit) => [unit.id, getDialogue(unit.id)]),
  );

  const built = units.map((unit, position) => {
    const earlier = units.slice(0, position);
    const earlierDialogues = earlier
      .slice(-REVIEW_LOOKBACK)
      .reverse()
      .map((candidate) => ({
        unit: candidate,
        dialogue: dialogues.get(candidate.id) ?? null,
      }))
      .filter((entry): entry is { unit: typeof unit; dialogue: DialogueInput } =>
        Boolean(entry.dialogue),
      );

    return buildUnitPractice({
      unit,
      earlierWords: getWordsTaughtBefore(unit),
      unitWords: getWordsForUnit(unit.id),
      grammar: getGrammarForUnit(unit.id),
      dialogue: dialogues.get(unit.id) ?? null,
      earlierDialogues,
    });
  });

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(
    OUT,
    `${JSON.stringify({ version: PRACTICE_VERSION, units: built }, null, 2)}\n`,
    "utf8",
  );

  const thin = built.filter((entry) => entry.exercises.length < 3);
  const total = built.reduce((sum, entry) => sum + entry.exercises.length, 0);
  console.log(
    `practice: ${built.length} units, ${total} items, ${thin.length} under three items`,
  );
  for (const entry of thin) {
    console.log(`  ${entry.unitId} (band ${entry.band} #${entry.index}): ${entry.exercises.length}`);
  }
}

main();
