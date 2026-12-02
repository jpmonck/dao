#!/usr/bin/env tsx
/**
 * Measure text against a band, before it ships.
 *
 * The reading library's claims are measured, not asserted: every item must clear
 * 95% at the band it declares, and `lib/reading/library.test.ts` fails the build
 * on a shortfall. That is the right gate, but it only speaks after the text is
 * already in the file — and a writer needs to know *now* that 即使 is outside
 * band 4.
 *
 *   pnpm read:measure 4 "即使这样，他也没有放弃。"
 *   pnpm read:measure 7 --file draft.txt
 *
 * It prints the coverage ratio, every token the band has not taught, and whether
 * the text would be queued (95%) or read as extensive (98%). The out-of-band
 * list is the useful part: it is the rewrite instruction.
 */

import { readFileSync } from "node:fs";

import { getWords } from "@/lib/content/load";
import { coverageOf, EXTENSIVE_COVERAGE, USABLE_COVERAGE, vocabularyThroughBand } from "@/lib/reading/coverage";
import { buildLexicon } from "@/lib/reading/segment";

const args = process.argv.slice(2);
const band = Number(args[0]);
if (!Number.isInteger(band) || band < 1 || band > 7) {
  console.error("usage: pnpm read:measure <band 1-7> <text> | --file <path>");
  process.exit(2);
}

const fileIndex = args.indexOf("--file");
const text =
  fileIndex !== -1
    ? readFileSync(args[fileIndex + 1]!, "utf8")
    : args.slice(1).join(" ");

if (text.trim().length === 0) {
  console.error("nothing to measure");
  process.exit(2);
}

const words = getWords();
const lexicon = buildLexicon(words);
const known = vocabularyThroughBand(words, band);
const coverage = coverageOf(text, lexicon, known);

// The tokens the band has not taught, with a count so a repeated word is fixed
// once. This is `coverage.unknown` rather than a second pass over the text: the
// ratio above is computed from exactly this list, so printing anything else
// would let the verdict and the rewrite instruction disagree.
const unknownWords = coverage.unknown.filter((token) => token.text.length > 1);
const unknownCharacters = coverage.unknown.filter((token) => token.text.length === 1);

const percent = (ratio: number) => `${(ratio * 100).toFixed(2)}%`;

console.log(`band ${band}: ${percent(coverage.ratio)} coverage over ${coverage.total} tokens`);
console.log(
  `  ${coverage.ratio >= EXTENSIVE_COVERAGE ? "extensive reading" : coverage.ratio >= USABLE_COVERAGE ? "usable, not extensive" : "below the 95% floor — not readable at this band"}`,
);

if (unknownWords.length > 0) {
  console.log("  words this band has not taught:");
  for (const token of unknownWords) {
    console.log(`    ${token.text}${token.count > 1 ? ` ×${token.count}` : ""}`);
  }
}
if (unknownCharacters.length > 0) {
  console.log("  characters this band has not taught:");
  console.log(`    ${unknownCharacters.map((token) => token.text).join(" ")}`);
}

// A hard floor for scripting: the same threshold the build enforces.
process.exit(coverage.ratio >= USABLE_COVERAGE ? 0 : 1);
