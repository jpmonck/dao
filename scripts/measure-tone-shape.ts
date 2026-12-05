#!/usr/bin/env node
/**
 * Measure the pitch shape of every tone clip, and whether it matches its label.
 *
 *   pnpm tone:shape               # every clip
 *   pnpm tone:shape -- --limit 8  # eight syllables, for a quick look
 *
 * ## Why this exists
 *
 * The user asked, of the six-voice tone audio: "some of the tones sound
 * identical, are you sure the voice files are actually different?" The files
 * are different — every clip in a quartet is a separate take with its own hash —
 * but being different is not the same as being *usable*. A minimal-pair drill
 * only works if the contrast it asks about is audible.
 *
 * This asks each clip the phonetic question for its tone, independently of
 * `lib/pronunciation/tone-scorer` (which is tuned for learner speech, not for
 * judging published audio):
 *
 *   tone 1 → level      tone 2 → rising      tone 3 → dipping      tone 4 → falling
 *
 * Measured on the corpus as shipped (`妈，麻，马，骂。` cut into four):
 *
 *   tone 1  68% level     tone 2  83% rise
 *   tone 3  48% FALL      tone 4  68% fall
 *
 * Tone 3 is the outlier: in the list carrier 马 is non-final, where a third tone
 * is a half-third tone — a fall to low, no rise. That makes 马 and 骂 sound
 * alike, which is why 3→4 is the largest confusion. A carrier that adds 啊
 * ("妈，麻，马啊，骂。") produces a real dip in both voices tested (rise +7.2
 * and +3.3 semitones), so the fix is understood; whether to ship it is a content
 * decision, not a measurement one.
 *
 * Exit code is always 0: this is a measurement, not a gate. The gate for
 * presence is `lib/audio/tone-voices.test.ts`.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadToneVoiceManifest } from "@/lib/audio/tone-voices";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  stabiliseOctaves,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";

const SAMPLE_RATE = 24000;

type Shape = "level" | "rise" | "dip" | "fall" | "unclear";

function smooth(xs: number[], width = 5): number[] {
  const half = Math.floor(width / 2);
  return xs.map((_, i) => {
    const window = xs.slice(Math.max(0, i - half), Math.min(xs.length, i + half + 1));
    return [...window].sort((a, b) => a - b)[Math.floor(window.length / 2)];
  });
}

function median(xs: number[]): number {
  return [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
}

function semitonesOf(file: string): number[] | null {
  const wav = path.join(os.tmpdir(), `dao-shape-${process.pid}-${Date.now()}.wav`);
  try {
    const r = spawnSync(
      "ffmpeg",
      ["-v", "error", "-y", "-i", file, "-ac", "1", "-ar", String(SAMPLE_RATE), wav],
      { stdio: "ignore" },
    );
    if (r.status !== 0) return null;
    const decoded = decodeWavToMonoFloat32(new Uint8Array(fs.readFileSync(wav)));
    if (!decoded) return null;
    const contour = extractPitchContour(decoded.samples, SAMPLE_RATE);
    const semis = toSemitones(contour.hz.filter((hz) => hz > 0));
    if (semis.length < 8) return null;
    return smooth(stabiliseOctaves(semis));
  } finally {
    fs.rmSync(wav, { force: true });
  }
}

function classify(semis: number[]): Shape {
  // Onset and offset are where tracking is least reliable; read the body.
  const trim = Math.max(1, Math.round(semis.length * 0.12));
  const body = semis.slice(trim, semis.length - trim);
  if (body.length < 4) return "unclear";
  const third = Math.max(1, Math.floor(body.length / 3));
  const head = median(body.slice(0, third));
  const tail = median(body.slice(-third));
  const sorted = [...body].sort((a, b) => a - b);
  const low = sorted[Math.floor(sorted.length * 0.15)];
  const high = sorted[Math.floor(sorted.length * 0.85)];
  const rise = tail - head;
  const span = high - low;

  if (low <= Math.min(head, tail) - 1.2 && rise > -1.5) return "dip";
  if (span <= 3.5 && Math.abs(rise) <= 1.5) return "level";
  if (rise >= 1.8) return "rise";
  if (rise <= -1.8) return "fall";
  return "unclear";
}

function expected(tone: number): Shape {
  return tone === 1 ? "level" : tone === 2 ? "rise" : tone === 3 ? "dip" : "fall";
}

function main(): void {
  const limitIndex = process.argv.indexOf("--limit");
  const limit =
    limitIndex >= 0 ? Number(process.argv[limitIndex + 1]) : Number.POSITIVE_INFINITY;

  const manifest = loadToneVoiceManifest();
  const syllables = [...manifest.syllables, ...(manifest.partial ?? [])].slice(
    0,
    Number.isFinite(limit) ? limit : undefined,
  );

  const perTone = new Map<number, Map<Shape, number>>();
  const perTalker = new Map<string, { total: number; matches: number }>();
  let total = 0;
  let matches = 0;
  let unreadable = 0;

  for (const syllable of syllables) {
    for (const word of syllable.words) {
      for (const [talker, clip] of Object.entries(word.audio)) {
        const file = path.join("public", clip.file.replace(/^\//, ""));
        if (!fs.existsSync(file)) {
          unreadable += 1;
          continue;
        }
        const semis = semitonesOf(file);
        if (!semis) {
          unreadable += 1;
          continue;
        }
        const shape = classify(semis);
        const row = perTone.get(word.tone) ?? new Map<Shape, number>();
        row.set(shape, (row.get(shape) ?? 0) + 1);
        perTone.set(word.tone, row);

        const stat = perTalker.get(talker) ?? { total: 0, matches: 0 };
        stat.total += 1;
        total += 1;
        if (shape === expected(word.tone)) {
          stat.matches += 1;
          matches += 1;
        }
        perTalker.set(talker, stat);
      }
    }
  }

  if (total === 0) {
    console.log("no clips measured");
    return;
  }

  console.log(`${total} clips measured, ${unreadable} unreadable`);
  console.log(`pitch shape matches the tone's phonetics: ${((100 * matches) / total).toFixed(1)}%`);
  console.log("");
  for (const tone of [1, 2, 3, 4]) {
    const row = perTone.get(tone);
    if (!row) continue;
    const n = [...row.values()].reduce((a, b) => a + b, 0);
    const ordered = [...row.entries()].sort((a, b) => b[1] - a[1]);
    const ok = row.get(expected(tone)) ?? 0;
    console.log(
      `tone ${tone}: ${((100 * ok) / n).toFixed(0)}% ${expected(tone)} (n=${n}) — ` +
        ordered.map(([shape, count]) => `${shape} ${((100 * count) / n).toFixed(0)}%`).join(", "),
    );
  }
  console.log("");
  console.log(
    "per talker: " +
      [...perTalker]
        .map(([talker, s]) => `${talker} ${((100 * s.matches) / s.total).toFixed(0)}%`)
        .join(", "),
  );
}

main();
