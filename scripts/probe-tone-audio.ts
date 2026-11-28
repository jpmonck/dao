/**
 * Is the missing final-syllable tone a property of *this* voice, or of the
 * provider?
 *
 *   pnpm tone:probe
 *
 * Gate A and Gate B both failed for the same reason: in the committed clips the
 * second syllable of a word is a declination ramp, so the last tone does not
 * exist to be scored. Final T2 falls 1.1 st and final T4 falls 2.2 st with a
 * 5.8 st spread inside each class, which is not separable at any threshold.
 *
 * That leaves two candidates — the voice, or the way the text is asked for — and
 * this script separates them by synthesising the same 47 words three ways and
 * measuring the same statistic on each:
 *
 *   yunxi@1.00      the committed voice, re-synthesised as a control
 *   xiaoxiao@1.00   a different voice, same delivery
 *   xiaoxiao@0.75   the same different voice, slower
 *
 * Slowing delivery is the cheap hypothesis worth testing: reduction is what
 * flattens an unstressed final syllable, and a slower rate gives the voice room
 * to realise the contour it is skipping.
 *
 * Audio goes to a temp directory, not the repo: this is a measurement, and the
 * answer is a number in the plan rather than 150 more committed clips.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { azureProvider, voiceFor } from "@/lib/audio/tts";
import { parseGoldenSet, type GoldenItem, type LabelTone } from "@/lib/eval/golden";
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

for (const name of [".env.local", ".env"]) {
  const file = path.join(process.cwd(), name);
  if (!fs.existsSync(file)) continue;
  try {
    process.loadEnvFile(file);
    break;
  } catch {
    // Fall back to the ambient environment.
  }
}

const ROOT = path.join(process.cwd(), "content", "eval");
const OUT = path.join(os.tmpdir(), "dao-tone-probe");
const SAMPLE_RATE = 16_000;
const TONES: readonly LabelTone[] = [1, 2, 3, 4];

interface Condition {
  id: string;
  voice: string;
  rate: number;
}

const CONDITIONS: Condition[] = [
  { id: "yunxi@1.00", voice: voiceFor("narrator", "zh"), rate: 1 },
  { id: "xiaoxiao@1.00", voice: voiceFor("tutor", "zh"), rate: 1 },
  { id: "xiaoxiao@0.75", voice: voiceFor("tutor", "zh"), rate: 0.75 },
];

const set = parseGoldenSet(JSON.parse(fs.readFileSync(path.join(ROOT, "tone-golden.json"), "utf8")));
const synthetic = set.items.filter((item) => item.tier === "synthetic");

function toWav(mp3: Uint8Array, destination: string): void {
  const temp = path.join(os.tmpdir(), `dao-probe-${process.pid}-${Date.now()}.mp3`);
  fs.writeFileSync(temp, mp3);
  try {
    const result = spawnSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", "-i", temp, "-ar", String(SAMPLE_RATE), "-ac", "1", "-sample_fmt", "s16", destination],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error(`ffmpeg failed for ${path.basename(destination)}`);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

async function ensure(condition: Condition, item: GoldenItem): Promise<string | null> {
  const dir = path.join(OUT, condition.id);
  const destination = path.join(dir, `${item.id}.wav`);
  if (fs.existsSync(destination)) return destination;
  fs.mkdirSync(dir, { recursive: true });
  const result = await azureProvider().synthesize({
    text: item.text,
    lang: "zh",
    voice: condition.voice,
    rate: condition.rate,
    format: "mp3",
  });
  toWav(result.audio, destination);
  return destination;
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

interface Loaded {
  item: GoldenItem;
  semitones: number[];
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

function measure(condition: Condition, clips: Loaded[]): void {
  const citation = clips.filter((clip) => clip.item.tones.length === 1);
  const words = clips.filter((clip) => clip.item.tones.length > 1);
  const space: SpeakerSpace = speakerSpaceFromContours(citation.map((clip) => clip.semitones)) ?? defaultSpeakerSpace();

  const score = (finalPosition?: "citation" | "final") => {
    let correct = 0;
    const positions = [0, 1].map(() => ({ total: 0, correct: 0 }));
    for (const clip of words) {
      const levels = toChao(clip.semitones, space);
      if (levels.length < 2) continue;
      const ranked = sequencesOf(clip.item.tones.length)
        .map((sequence) => ({ sequence, distance: scoreInSpeakerSpace(levels, sequence, { finalPosition }).distance }))
        .sort((a, b) => a.distance - b.distance);
      const hit = clip.item.tones.every((tone, index) => ranked[0].sequence[index] === tone);
      if (hit) correct += 1;
      clip.item.tones.forEach((tone, index) => {
        positions[index] ??= { total: 0, correct: 0 };
        positions[index].total += 1;
        if (ranked[0].sequence[index] === tone) positions[index].correct += 1;
      });
    }
    return { correct, positions };
  };

  console.log(`\n=== ${condition.id} (${condition.voice} @ ${condition.rate}) ===`);
  console.log(`  space ${space.lowSt.toFixed(1)}..${space.highSt.toFixed(1)} st`);
  for (const [name, finalPosition] of [["citation targets", undefined], ["final targets", "final"]] as const) {
    const { correct, positions } = score(finalPosition);
    console.log(
      `  ${name.padEnd(17)} words ${correct}/${words.length} = ${((correct / Math.max(1, words.length)) * 100).toFixed(1)}% · ` +
        `pos ${positions.map((entry, index) => `#${index + 1} ${entry.correct}/${entry.total}`).join(" ")}`,
    );
  }
  console.log("  second-syllable net change by final tone (st):");
  for (const tone of TONES) {
    const values: number[] = [];
    for (const clip of words.filter((entry) => entry.item.tones[entry.item.tones.length - 1] === tone)) {
      const half = Math.floor(clip.semitones.length / 2);
      const tail = clip.semitones.slice(half);
      if (tail.length < 3) continue;
      values.push(tail[tail.length - 1] - tail[0]);
    }
    if (values.length === 0) continue;
    console.log(
      `    T${tone}: ${mean(values) >= 0 ? "+" : ""}${mean(values).toFixed(1)} st · sd ${sd(values).toFixed(1)} (n=${values.length})`,
    );
  }
}

async function main(): Promise<void> {
  console.log(`Synthesising ${synthetic.length} items in ${CONDITIONS.length} conditions into ${OUT}`);
  console.log("(clips are cached; re-running only measures)\n");

  for (const condition of CONDITIONS) {
    for (const item of synthetic) await ensure(condition, item);
  }

  for (const condition of CONDITIONS) {
    const contours: Array<{ item: GoldenItem; hz: number[] }> = [];
    for (const item of synthetic) {
      const file = path.join(OUT, condition.id, `${item.id}.wav`);
      if (!fs.existsSync(file)) continue;
      const decoded = decodeWavToMonoFloat32(fs.readFileSync(file));
      if (!decoded) continue;
      const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
      if (contour.hz.length < 4) continue;
      contours.push({ item, hz: contour.hz });
    }

    // The reference is the voice's own median, not a pooled one. Pooling a male
    // and a female voice puts the reference between them, which shifts every
    // clip's semitones by a constant that `chaoLevel`'s clamping then turns into
    // a different score. Measured: pooling dropped the control condition from
    // 11/47 to 3/47 on audio that had not changed at all.
    const referenceHz = median(contours.flatMap((entry) => entry.hz));
    const clips: Loaded[] = contours.map(({ item, hz }) => ({
      item,
      semitones: stabiliseOctaves(anchorOctaves(toSemitones(hz, referenceHz))),
    }));
    console.log(`\nreference F0 (${condition.id}): ${referenceHz.toFixed(0)} Hz · ${clips.length} clips`);
    measure(condition, clips);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
