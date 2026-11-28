/**
 * Compare the human tier against the synthetic one, the same way, in each
 * tier's own speaker space.
 *
 *   pnpm tone:eval:human
 *
 * This is the command the recordings exist for. S3b's synthetic numbers are
 * bounded by what a synthesiser chooses to realise — final T2 and T4 come back
 * 1.1 st apart with a 5.8 st spread inside each class — so the question this
 * answers is not "is the scorer better now" but "does real speech carry the
 * contrast the synthesiser drops".
 *
 * Each tier is scored in a space bootstrapped from *its own* citation items,
 * because a learner is calibrated on their own voice and pooling two speakers
 * into one range would make both wrong. The tiers are then printed side by side
 * and never averaged.
 *
 * Exits 0 when there is nothing recorded yet, with a line that says so. It is a
 * measurement waiting for data, not a gate, and it is deliberately not in CI.
 */
import fs from "node:fs";
import path from "node:path";

import { parseGoldenSet, type GoldenSet, type LabelTone } from "@/lib/eval/golden";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  stabiliseOctaves,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";
import {
  anchorOctaves,
  defaultSpeakerSpace,
  scoreInSpeakerSpace,
  speakerSpaceFromContours,
  toChao,
  type SpeakerSpace,
} from "@/lib/pronunciation/speaker-space";

const ROOT = path.join(process.cwd(), "content", "eval");
const TONES: readonly LabelTone[] = [1, 2, 3, 4];

interface Clip {
  tones: LabelTone[];
  text: string;
  semitones: number[];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function mean(values: number[]): number {
  return values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sd(values: number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  return Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
}

function sequencesOf(count: number): LabelTone[][] {
  let out: LabelTone[][] = [[]];
  for (let i = 0; i < count; i++) {
    const next: LabelTone[][] = [];
    for (const prefix of out) for (const tone of TONES) next.push([...prefix, tone]);
    out = next;
  }
  return out;
}

function load(set: GoldenSet): Clip[] {
  const hz: Array<{ clip: Omit<Clip, "semitones">; hz: number[] }> = [];
  for (const item of set.items) {
    const file = path.join(ROOT, item.audio);
    if (!fs.existsSync(file)) continue;
    const decoded = decodeWavToMonoFloat32(fs.readFileSync(file));
    if (!decoded) continue;
    const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
    if (contour.hz.length < 4) continue;
    hz.push({ clip: { tones: item.tones, text: item.text }, hz: contour.hz });
  }
  if (hz.length === 0) return [];
  const referenceHz = median(hz.flatMap((entry) => entry.hz));
  return hz.map((entry) => ({
    ...entry.clip,
    semitones: stabiliseOctaves(anchorOctaves(toSemitones(entry.hz, referenceHz))),
  }));
}

function report(name: string, clips: Clip[]): void {
  if (clips.length === 0) {
    console.log(`\n=== ${name} ===\n  no clips yet`);
    return;
  }
  const citation = clips.filter((clip) => clip.tones.length === 1);
  const words = clips.filter((clip) => clip.tones.length > 1);
  const space: SpeakerSpace = speakerSpaceFromContours(citation.map((clip) => clip.semitones)) ?? defaultSpeakerSpace();

  let citationHits = 0;
  for (const clip of citation) {
    const levels = toChao(clip.semitones, space);
    if (levels.length < 2) continue;
    const ranked = sequencesOf(1)
      .map((sequence) => ({ sequence, distance: scoreInSpeakerSpace(levels, sequence).distance }))
      .sort((a, b) => a.distance - b.distance);
    if (ranked[0]?.sequence[0] === clip.tones[0]) citationHits += 1;
  }

  let wordHits = 0;
  const positions = [0, 1].map(() => ({ total: 0, correct: 0 }));
  for (const clip of words) {
    const levels = toChao(clip.semitones, space);
    if (levels.length < 2) continue;
    const ranked = sequencesOf(clip.tones.length)
      .map((sequence) => ({ sequence, distance: scoreInSpeakerSpace(levels, sequence).distance }))
      .sort((a, b) => a.distance - b.distance);
    if (clip.tones.every((tone, index) => ranked[0]?.sequence[index] === tone)) wordHits += 1;
    clip.tones.forEach((tone, index) => {
      positions[index] ??= { total: 0, correct: 0 };
      positions[index].total += 1;
      if (ranked[0]?.sequence[index] === tone) positions[index].correct += 1;
    });
  }

  console.log(`\n=== ${name} (${clips.length} clips) ===`);
  console.log(
    `  space ${space.lowSt.toFixed(1)}..${space.highSt.toFixed(1)} st · ` +
      `citation ${citationHits}/${citation.length} = ${((citationHits / Math.max(1, citation.length)) * 100).toFixed(1)}%`,
  );
  console.log(
    `  words ${wordHits}/${words.length} = ${((wordHits / Math.max(1, words.length)) * 100).toFixed(1)}% · ` +
      positions.map((entry, index) => `#${index + 1} ${entry.correct}/${entry.total}`).join(" "),
  );

  // The contrast question, stated the same way for both tiers.
  console.log("  second-syllable net change by final tone (st):");
  for (const tone of TONES) {
    const values: number[] = [];
    for (const clip of words.filter((entry) => entry.tones[entry.tones.length - 1] === tone)) {
      const tail = clip.semitones.slice(Math.floor(clip.semitones.length / 2));
      if (tail.length < 3) continue;
      values.push(tail[tail.length - 1] - tail[0]);
    }
    if (values.length === 0) continue;
    console.log(
      `    T${tone}: ${mean(values) >= 0 ? "+" : ""}${mean(values).toFixed(1)} st · sd ${sd(values).toFixed(1)} (n=${values.length})`,
    );
  }
}

const synthetic = parseGoldenSet(JSON.parse(fs.readFileSync(path.join(ROOT, "tone-golden.json"), "utf8")));
const humanPath = path.join(ROOT, "tone-golden-human.json");

console.log("Tone evaluation, per tier, each in its own speaker space.");
report("synthetic (Xiaoxiao TTS)", load(synthetic));

if (!fs.existsSync(humanPath)) {
  console.log("\n=== human ===\n  no human manifest yet");
  console.log("\nRecord the set with `pnpm tone:sheet`, then `pnpm tone:ingest <dir> --speaker <id> --consent`.");
  process.exit(0);
}

const human = parseGoldenSet(JSON.parse(fs.readFileSync(humanPath, "utf8")));
report("human", load(human));
console.log("");
