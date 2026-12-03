#!/usr/bin/env node
/**
 * Pool several learners' exam records and ask whether the gate is met.
 *
 *   pnpm exam:calibrate packs/*.json
 *   pnpm exam:calibrate --allow-mixed-builds packs/*.json
 *
 * Reads pack files produced by the app's "download calibration record" control
 * (see `lib/exam/pack.ts`), pools the entries, and reports the reliability table
 * and Brier score per band against the plan's 100-mock target.
 *
 * What this can and cannot conclude:
 *
 *  - It CAN tell you whether the readiness estimate was honest on this many
 *    sittings, and where it was over- or under-confident.
 *  - It CANNOT make a small sample into a large one. With 30 sittings the
 *    Brier score has a confidence interval wide enough to hide a real defect,
 *    so the script prints the count and says the gate is unmet rather than
 *    quoting a decimal as if it settled the question.
 *  - It refuses to pool different builds unless told to, because a changed
 *    paper, threshold or prior makes the probabilities incomparable.
 *
 * No network, no writes. Exit code is 1 when the gate is unmet, so this can be
 * wired into a check once there is data to check.
 */

import { readFileSync } from "node:fs";

import {
  parsePack,
  perBand,
  poolPacks,
  type CalibrationPack,
  type PackEntry,
} from "@/lib/exam/pack";
import { CALIBRATION_TARGET, calibrate, type Prediction } from "@/lib/exam/readiness";

const argv = process.argv.slice(2);
const allowMixedBuilds = argv.includes("--allow-mixed-builds");
const files = argv.filter((argument) => !argument.startsWith("--"));

if (files.length === 0) {
  console.error(
    [
      "usage: pnpm exam:calibrate [--allow-mixed-builds] <pack.json> [...]",
      "",
      "Packs come from the exam page: complete a mock, then choose",
      '"download calibration record". No account, upload or network is involved.',
    ].join("\n"),
  );
  process.exit(2);
}

const packs: CalibrationPack[] = [];
let rejected = 0;
let readFailures = 0;

for (const file of files) {
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    console.error(`  ${file}: could not be read`);
    readFailures += 1;
    continue;
  }
  const parsed = parsePack(raw);
  if ("error" in parsed) {
    console.error(`  ${file}: ${parsed.error}`);
    readFailures += 1;
    continue;
  }
  rejected += parsed.rejected;
  if (parsed.rejected > 0) {
    console.error(`  ${file}: ${parsed.rejected} entr${parsed.rejected === 1 ? "y" : "ies"} dropped as invalid`);
  }
  packs.push(parsed.pack);
}

if (packs.length === 0) {
  console.error("no readable packs");
  process.exit(2);
}

const pooled = poolPacks(packs, { allowMixedBuilds, rejected });
const total = pooled.entries.length;

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text : text + " ".repeat(width - text.length);
}

console.log("");
console.log(`Packs read        ${packs.length}${readFailures > 0 ? ` (${readFailures} unreadable)` : ""}`);
console.log(`Build             ${pooled.builds.join(", ")}`);
console.log(`Completed mocks   ${total}${rejected > 0 ? ` (${rejected} invalid rows dropped)` : ""}`);
console.log(`Target            ${CALIBRATION_TARGET} per band`);

if (pooled.excluded.length > 0) {
  console.log("");
  console.log("Excluded, different build — not comparable:");
  for (const entry of pooled.excluded) {
    console.log(`  ${entry.build}: ${entry.entries} entries`);
  }
  console.log("  Re-run with --allow-mixed-builds only if you know the papers are equivalent.");
}

const bands = perBand(pooled.entries);
if (bands.length === 0) {
  console.log("");
  console.log("No completed mocks in any pack. A pack is written from attempts already");
  console.log("finished, so an empty one means no mock was ever completed.");
  process.exit(1);
}

console.log("");
console.log(`  ${pad("Band", 6)}${pad("Mocks", 7)}${pad("Pass", 7)}${pad("Brier", 9)}${pad("MAE", 9)}${pad("Gate", 8)}`);

let unmet = 0;
for (const { band, count } of bands) {
  const entries: PackEntry[] = pooled.entries.filter((entry) => entry.band === band);
  const predictions: Prediction[] = entries.map((entry, index) => ({
    attemptId: `pooled-${band}-${index}`,
    at: entry.date,
    probability: entry.probability,
    outcome: entry.outcome,
  }));
  const report = calibrate(predictions, count);
  const passes = entries.filter((entry) => entry.outcome === 1).length;
  const gate = count >= CALIBRATION_TARGET ? "met" : `${count}/${CALIBRATION_TARGET}`;
  if (count < CALIBRATION_TARGET) unmet += 1;

  console.log(
    `  ${pad(String(band), 6)}${pad(String(count), 7)}${pad(`${passes}`, 7)}` +
      `${pad(report.brier === null ? "—" : report.brier.toFixed(4), 9)}` +
      `${pad(report.meanAbsoluteError === null ? "—" : report.meanAbsoluteError.toFixed(4), 9)}` +
      `${pad(gate, 8)}`,
  );
}

/**
 * The reliability table, pooled. Printed only for bands past the minimum, and
 * with the count in each bin, because a bin holding one prediction reads as a
 * dramatic error and is nothing of the kind.
 */
for (const { band, count } of bands) {
  const entries = pooled.entries.filter((entry) => entry.band === band);
  const predictions: Prediction[] = entries.map((entry, index) => ({
    attemptId: `pooled-${band}-${index}`,
    at: entry.date,
    probability: entry.probability,
    outcome: entry.outcome,
  }));
  const report = calibrate(predictions, count);
  if (!report.available || report.bins.length === 0) continue;

  console.log("");
  console.log(`HSK ${band} reliability — predicted vs observed pass rate`);
  console.log(`  ${pad("Bin", 12)}${pad("n", 6)}${pad("Predicted", 12)}${pad("Observed", 11)}Gap`);
  for (const bin of report.bins) {
    const gap = bin.observed - bin.predicted;
    console.log(
      `  ${pad(`${pct(bin.lower)}–${pct(bin.upper)}`, 12)}${pad(String(bin.count), 6)}` +
        `${pad(pct(bin.predicted), 12)}${pad(pct(bin.observed), 11)}` +
        `${gap >= 0 ? "+" : ""}${pct(gap)}`,
    );
  }
}

console.log("");
if (unmet === 0) {
  console.log("Gate met: every band with data has reached the target.");
  console.log("Read the reliability table before calling the estimate calibrated — a");
  console.log("passing count is necessary, not sufficient.");
} else {
  console.log(`Gate unmet: ${unmet} band${unmet === 1 ? " is" : "s are"} short of ${CALIBRATION_TARGET}.`);
  console.log("Nothing here is wrong; there is simply not enough evidence yet. The app");
  console.log("says the same thing on the exam page rather than showing a badge.");
}
console.log("");

process.exit(unmet === 0 ? 0 : 1);
