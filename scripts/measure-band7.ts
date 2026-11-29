/**
 * Measure Band 7 against the material it has to carry.
 *
 *   npx tsx scripts/measure-band7.ts
 *
 * Band 7 is 5,578 rows in 40 units, so it has two failure modes the smaller
 * bands could not hit: a word can appear in two units (teaching it twice) or in
 * none (losing it), and two words in one unit can share their top gloss, which
 * makes the lesson's "Say: clean" recall prompt a coin flip.
 *
 * This script prints the shared sequencing table (`lib/content/band-sequencing.ts`)
 * and then audits those two invariants. It is read-only. The enforced version
 * lives in `lib/content/band1-readability.test.ts` (BAND7_*) and
 * `lib/audio/build-lesson.test.ts`.
 */

import { formatBandSequencing, measureBandSequencing } from "../lib/content/band-sequencing";
import { getUnits, getWordsByIds } from "../lib/content/load";
import { promptGlosses } from "../lib/audio/build-lesson";

const BAND = 7;

const report = measureBandSequencing(BAND);
const units = getUnits(BAND);
const everyWord = units.flatMap((unit) => unit.wordIds);
const taught = new Map<string, string[]>();
for (const unit of units) {
  for (const wordId of unit.wordIds) {
    const list = taught.get(wordId) ?? [];
    list.push(unit.id);
    taught.set(wordId, list);
  }
}
const duplicated = [...taught].filter(([, list]) => list.length > 1);
const missing =
  getWordsByIds(everyWord).length === everyWord.length ? [] : ["id not in words.json"];

const collisions: string[] = [];
for (const unit of units) {
  const words = getWordsByIds(unit.wordIds);
  const prompts = promptGlosses(words);
  const byPrompt = new Map<string, string[]>();
  for (const word of words) {
    const prompt = (prompts.get(word.id) ?? "").toLowerCase();
    const list = byPrompt.get(prompt) ?? [];
    list.push(word.hanzi);
    byPrompt.set(prompt, list);
  }
  for (const [prompt, hanzi] of byPrompt) {
    if (hanzi.length > 1) {
      collisions.push(`${unit.id}: ${hanzi.join(", ")} all prompt "${prompt}"`);
    }
  }
}

const table = formatBandSequencing(report);
const sizes = units.map((unit) => `${unit.index}:${unit.wordIds.length}`).join(" ");
const rows = units.reduce((sum, unit) => sum + unit.wordIds.length, 0);

console.log(`# Band ${BAND} measurement\n`);
console.log(table);
console.log("");
console.log("## Invariants");
console.log(`unit sizes (index:words)  ${sizes}`);
console.log(`rows                      ${rows}`);
console.log(`distinct word ids         ${taught.size}`);
console.log(`taught in two units       ${duplicated.length}`);
console.log(`missing from words.json   ${missing.length}`);
console.log(
  `recall-prompt collisions  ${collisions.length}${collisions.length ? `\n  ${collisions.join("\n  ")}` : ""}`,
);
console.log(
  `own practice under three  ${
    report.units
      .filter((unit) => unit.ownItems < 3)
      .map((unit) => unit.unitId)
      .join(" ") || "none"
  }`,
);
