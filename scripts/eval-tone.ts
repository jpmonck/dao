/**
 * Score the tone scorer against the golden set.
 *
 *   pnpm tone:eval                 # report; fail if agreement regresses
 *   pnpm tone:eval --fit           # also print recommended thresholds
 *   pnpm tone:eval --json out.json # write the report for the README
 *
 * Hermetic: committed WAVs, no network, no Azure, no ffmpeg. That is deliberate
 * — a gate that needs credentials is a gate that quietly stops running.
 *
 * There are two numbers here, and confusing them is how a build ends up lying:
 *
 *  - `TARGET_AGREEMENT` (85%) is the quality bar. The scorer does not meet it.
 *    At 61.7% it mislabels two out of five correctly-produced tones, which is
 *    why voice features must not claim to grade a learner yet.
 *  - `BASELINE_AGREEMENT` is the ratchet. It is the measured number, and the
 *    build fails if agreement drops below it. Tightening the ratchet upwards is
 *    a change you make deliberately, with the report in hand.
 *
 * A hard 85% gate was the original design and it was wrong: it made every push
 * fail for a reason nobody was acting on. A ratchet catches regressions, which
 * is what a build can actually enforce.
 */
import fs from "node:fs";
import path from "node:path";

import { parseGoldenSet, type GoldenItem } from "@/lib/eval/golden";
import { evaluateContour, fitThresholds, summarise, TONES, type ItemResult } from "@/lib/eval/tone-eval";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";

const ROOT = path.join(process.cwd(), "content", "eval");
const MANIFEST = path.join(ROOT, "tone-golden.json");
/** The quality bar. Not met yet — see the report. */
const TARGET_AGREEMENT = 0.85;
/**
 * The measured floor. Anything below this is a regression and fails the build.
 * Raise it whenever a fix is landed and verified.
 */
const BASELINE_AGREEMENT = 0.6;

function argValue(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  return index >= 0 && index + 1 < process.argv.length ? process.argv[index + 1] : null;
}

function scoreItem(item: GoldenItem): { result: ItemResult | null; reason: string | null } {
  const file = path.join(ROOT, item.audio);
  if (!fs.existsSync(file)) return { result: null, reason: `${item.id}: missing ${item.audio}` };

  const decoded = decodeWavToMonoFloat32(fs.readFileSync(file));
  if (!decoded) return { result: null, reason: `${item.id}: not a WAV we can decode` };

  const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
  const semitones = toSemitones(contour.hz);
  if (semitones.length < 2) {
    return { result: null, reason: `${item.id}: ${decoded.durationMs.toFixed(0)} ms, no usable pitch` };
  }

  return { result: evaluateContour(item, semitones), reason: null };
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function printConfusion(confusion: Record<1 | 2 | 3 | 4, Record<1 | 2 | 3 | 4, number>>): void {
  console.log("        predicted");
  console.log("label     T1    T2    T3    T4");
  for (const label of TONES) {
    const row = TONES.map((tone) => String(confusion[label][tone]).padStart(5)).join(" ");
    console.log(`  T${label}   ${row}`);
  }
}

function main(): void {
  const raw = fs.readFileSync(MANIFEST, "utf8");
  const set = parseGoldenSet(JSON.parse(raw));

  const results: ItemResult[] = [];
  const problems: string[] = [];
  for (const item of set.items) {
    const { result, reason } = scoreItem(item);
    if (result) results.push(result);
    if (reason) problems.push(reason);
  }

  if (problems.length > 0) {
    console.error("The golden set is not evaluable:");
    for (const problem of problems) console.error(`  ${problem}`);
    console.error("\nRun `pnpm tone:golden` to synthesise the synthetic tier.");
    process.exitCode = 1;
    return;
  }

  const report = summarise(results);
  const fit = process.argv.includes("--fit") ? fitThresholds(results) : null;

  console.log(`Golden set: ${set.items.length} items (${set.provenance.kind})`);
  console.log(`  ${set.description}\n`);
  console.log(`Agreement (nearest template is the labelled tone): ${percent(report.agreement)} over ${report.total}`);
  console.log(`Thresholds in force: match < ${report.threshold.match}, close < ${report.threshold.close}\n`);

  for (const tier of ["synthetic", "human"] as const) {
    const tierReport = report.tiers[tier];
    if (!tierReport) continue;
    console.log(`Tier: ${tier} (${tierReport.total} items)`);
    console.log(`  agreement ${percent(tierReport.agreement)} · median margin ${tierReport.medianMargin.toFixed(2)} semitones`);
    console.log(
      `  at threshold: ${tierReport.falseNegatives}/${tierReport.total} correctly-produced tones called wrong, ` +
        `${tierReport.falsePositives} wrong-tone template${tierReport.falsePositives === 1 ? "" : "s"} called match`,
    );
    const recalls = TONES.map((tone) => {
      const { support, correct } = tierReport.perTone[tone];
      return support === 0 ? `T${tone} n/a` : `T${tone} ${percent(correct / support)} (${correct}/${support})`;
    });
    console.log(`  per tone: ${recalls.join(" · ")}`);
    printConfusion(tierReport.confusion);
    console.log("");
  }

  if (fit) {
    console.log("Fit (balanced accuracy over correct-tone vs wrong-tone distances):");
    console.log(
      `  match ${fit.match} · close ${fit.close} · balanced accuracy ${percent(fit.balancedAccuracy)} ` +
        `(recall ${percent(fit.recall)}, specificity ${percent(fit.specificity)})`,
    );
    console.log(`  ${fit.changed} item${fit.changed === 1 ? "" : "s"} would change verdict if this were applied.`);
    console.log(
      "  This is a fit to the items above. On synthetic speech it fits one voice rendering canonical tones;",
    );
    console.log("  it is not human calibration, and must not be applied without the human tier.");
    console.log("");
  }

  const jsonPath = argValue("--json");
  if (jsonPath) {
    const payload = {
      generatedAt: new Date().toISOString(),
      provenance: set.provenance,
      report,
      fit,
    };
    fs.writeFileSync(jsonPath, `${JSON.stringify(payload, null, 2)}\n`);
    console.log(`Report written to ${jsonPath}`);
  }

  if (report.agreement < BASELINE_AGREEMENT) {
    console.error(
      `\nAgreement ${percent(report.agreement)} is below the ${percent(BASELINE_AGREEMENT)} baseline: this is a regression. ` +
        "A change to the tracker, templates or thresholds made the scorer worse.",
    );
    process.exitCode = 1;
    return;
  }

  if (report.agreement < TARGET_AGREEMENT) {
    console.log(
      `\nADVISORY: agreement ${percent(report.agreement)} is under the ${percent(TARGET_AGREEMENT)} target. ` +
        "That is above the ratchet, so the build passes, but tone scores are not yet trustworthy enough " +
        "to grade a learner. See docs/MASTER_PLAN.md (S3) for the diagnosis.",
    );
    return;
  }

  console.log(`\nAgreement ${percent(report.agreement)} clears the ${percent(TARGET_AGREEMENT)} target.`);
}

main();
