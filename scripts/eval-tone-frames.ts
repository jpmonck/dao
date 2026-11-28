/**
 * Score the framed tier: the same words, spoken before a carrier so their last
 * syllable is phrase-medial.
 *
 *   pnpm tone:eval:frames
 *
 * This is the test S3b's diagnosis implies. In the isolated tier the final T2
 * of 金额 does not rise and the final T3 of 可爱 falls flat, so citation
 * templates cannot describe position two and word agreement stalled at 23.4%
 * even after pitch level was kept. If moving the word into a carrier restores
 * its final tone, agreement should rise well above that; if it does not, the
 * problem is the targets rather than the position.
 *
 * The speaker space is measured from the *citation* items in the main set — the
 * calibration drill a learner actually does — and then applied here. The framed
 * clips never contribute to their own range.
 *
 * Contract: the target word is the first `tones.length` syllables of the
 * utterance. Boundaries come from `alignSyllables`, and the confidence is
 * reported so a shallow valley is visible rather than silent.
 */
import fs from "node:fs";
import path from "node:path";

import { parseFrameGoldenSet, parseGoldenSet, type LabelTone } from "@/lib/eval/golden";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  stabiliseOctaves,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";
import {
  alignSyllables,
  anchorOctaves,
  defaultSpeakerSpace,
  scoreInSpeakerSpace,
  speakerSpaceFromContours,
  toChao,
  type SpeakerSpace,
} from "@/lib/pronunciation/speaker-space";

const ROOT = path.join(process.cwd(), "content", "eval");
const TONES: readonly LabelTone[] = [1, 2, 3, 4];

const isolated = parseGoldenSet(JSON.parse(fs.readFileSync(path.join(ROOT, "tone-golden.json"), "utf8")));
const framed = parseFrameGoldenSet(JSON.parse(fs.readFileSync(path.join(ROOT, "tone-golden-frames.json"), "utf8")));

interface Raw {
  hz: number[];
  times: number[];
  samples: Float32Array;
  sampleRate: number;
}

function read(item: { id: string; audio: string }): Raw | null {
  const file = path.join(ROOT, item.audio);
  if (!fs.existsSync(file)) return null;
  const decoded = decodeWavToMonoFloat32(fs.readFileSync(file));
  if (!decoded) return null;
  const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
  if (contour.hz.length < 4) return null;
  return { hz: contour.hz, times: contour.times, samples: decoded.samples, sampleRate: decoded.sampleRate };
}

// A shared F0 reference across every clip, so semitones mean the same thing
// everywhere. A per-clip median would delete the level differences the space
// exists to preserve.
const citationRaw = isolated.items
  .filter((item) => item.tones.length === 1)
  .map((item) => ({ item, raw: read(item) }))
  .filter((entry): entry is { item: typeof isolated.items[number]; raw: Raw } => entry.raw !== null);

const allHz = citationRaw.flatMap((entry) => entry.raw.hz);
const sortedHz = [...allHz].sort((a, b) => a - b);
const referenceHz = sortedHz[Math.floor(sortedHz.length / 2)];

const citationContours = citationRaw.map((entry) => stabiliseOctaves(anchorOctaves(toSemitones(entry.raw.hz, referenceHz))));
const space: SpeakerSpace = speakerSpaceFromContours(citationContours) ?? defaultSpeakerSpace();

function sequencesOf(count: number): LabelTone[][] {
  let out: LabelTone[][] = [[]];
  for (let i = 0; i < count; i++) {
    const next: LabelTone[][] = [];
    for (const prefix of out) for (const tone of TONES) next.push([...prefix, tone]);
    out = next;
  }
  return out;
}

interface Result {
  id: string;
  word: string;
  tones: LabelTone[];
  predicted: LabelTone[];
  correct: boolean;
  positions: boolean[];
  confidence: number;
  frames: number;
}

const results: Result[] = [];
// A missing clip means the set was never built. A clip that exists but whose
// pitch never tracks is a property of the recording, so it is skipped and
// reported instead of failing the run.
const missing: string[] = [];
const skipped: string[] = [];

// A pilot needs to run before every clip exists; the gate needs all of them.
const onlyIndex = process.argv.indexOf("--only");
const only = onlyIndex >= 0 && onlyIndex + 1 < process.argv.length ? new Set(process.argv[onlyIndex + 1].split(",")) : null;

for (const item of framed.items) {
  if (only && !only.has(item.id)) continue;
  const raw = read(item);
  if (!raw) {
    missing.push(`${item.id}: missing or unvoiced ${item.audio}`);
    continue;
  }

  const expectedSyllables = [...item.text].length;
  if (expectedSyllables <= item.tones.length) {
    skipped.push(`${item.id}: text has no syllables after the target word`);
    continue;
  }
  const { times, confidence } = alignSyllables(raw.samples, raw.sampleRate, expectedSyllables);
  if (times.length !== expectedSyllables + 1) {
    skipped.push(`${item.id}: could not find ${expectedSyllables} syllables`);
    continue;
  }

  // The target word ends where the third syllable begins.
  const targetEnd = times[item.tones.length];
  const semitones = stabiliseOctaves(anchorOctaves(toSemitones(raw.hz, referenceHz)));
  // `semitones` drops unvoiced frames, so it cannot be indexed by `raw.times`.
  const voicedTimes = raw.hz
    .map((hz, index) => (Number.isFinite(hz) ? raw.times[index] : Number.NaN))
    .filter((time) => Number.isFinite(time));
  if (process.argv.includes("--dump")) {
    const clean = semitones.map((value) => (value >= 0 ? `+${value.toFixed(0)}` : value.toFixed(0)));
    const last = voicedTimes[voicedTimes.length - 1] ?? Number.NaN;
    console.log(`\n${item.id} ${item.text} (${item.tones.join("-")}) · boundaries ${times.map((t) => (t * 1000).toFixed(0)).join(" / ")} ms · target ends ${(targetEnd * 1000).toFixed(0)} ms`);
    console.log(`  ${clean.join(" ")}`);
    console.log(`  voiced ${voicedTimes.length} frames from ${((voicedTimes[0] ?? 0) * 1000).toFixed(0)} to ${(last * 1000).toFixed(0)} ms`);
  }
  const target = semitones.filter((_, index) => voicedTimes[index] <= targetEnd && voicedTimes[index] >= times[0]);
  if (target.length < 4) {
    skipped.push(`${item.id}: only ${target.length} target frames`);
    continue;
  }

  const levels = toChao(target, space);
  const candidates = sequencesOf(item.tones.length)
    .map((sequence) => ({ sequence, distance: scoreInSpeakerSpace(levels, sequence).distance }))
    .sort((a, b) => a.distance - b.distance);
  const predicted = candidates[0].sequence;

  results.push({
    id: item.id,
    word: item.word,
    tones: item.tones,
    predicted,
    correct: predicted.every((tone, index) => tone === item.tones[index]),
    positions: item.tones.map((tone, index) => predicted[index] === tone),
    confidence,
    frames: target.length,
  });
}

if (missing.length > 0) {
  console.error("The framed set was not fully synthesised:");
  for (const problem of missing) console.error(`  ${problem}`);
  console.error("\nRun `pnpm tone:golden:frames` to synthesise the missing clips.");
  process.exitCode = 1;
}

const correct = results.filter((result) => result.correct).length;
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

console.log(`Framed golden set: ${results.length} scorable of ${framed.items.length} items`);
for (const note of skipped) console.log(`  skipped ${note}`);
console.log(`  carrier: ${framed.frame}`);
console.log(`  speaker space: low ${space.lowSt.toFixed(2)} st · high ${space.highSt.toFixed(2)} st · span ${(space.highSt - space.lowSt).toFixed(2)} st (${space.source})`);
console.log(`  alignment confidence: mean ${mean(results.map((result) => result.confidence)).toFixed(2)}\n`);

console.log(`Word agreement (phrase-medial): ${correct}/${results.length} = ${percent(correct / Math.max(1, results.length))}`);

const positions = [0, 1, 2, 3].map((index) => {
  const support = results.filter((result) => result.tones.length > index);
  return { index, support: support.length, correct: support.filter((result) => result.positions[index]).length };
});
console.log(
  `  per syllable position: ${positions
    .filter((entry) => entry.support > 0)
    .map((entry) => `#${entry.index + 1} ${percent(entry.correct / entry.support)} (${entry.correct}/${entry.support})`)
    .join(" · ")}`,
);

const perTone = TONES.map((tone) => {
  const support = results.filter((result) => result.tones[0] === tone);
  return { tone, support: support.length, correct: support.filter((result) => result.correct).length };
});
console.log(
  `  by first tone: ${perTone.map((entry) => (entry.support === 0 ? `T${entry.tone} n/a` : `T${entry.tone} ${percent(entry.correct / entry.support)}`)).join(" · ")}`,
);

// The question this set exists to answer, stated as a number: do the words whose
// final tone the isolated set could not express now score at position two?
const finals = new Map<LabelTone, { support: number; correct: number }>();
for (const result of results) {
  const tone = result.tones[result.tones.length - 1];
  const entry = finals.get(tone) ?? { support: 0, correct: 0 };
  entry.support += 1;
  if (result.positions[result.positions.length - 1]) entry.correct += 1;
  finals.set(tone, entry);
}
console.log(
  `  final syllable by tone: ${[...finals.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tone, entry]) => `T${tone} ${percent(entry.correct / entry.support)} (${entry.correct}/${entry.support})`)
    .join(" · ")}`,
);

console.log("\nMisses:");
for (const result of results.filter((entry) => !entry.correct).slice(0, 20)) {
  console.log(`  ${result.id.padEnd(12)} ${result.word.padEnd(4)} heard ${result.tones.join("-")} as ${result.predicted.join("-")}`);
}
