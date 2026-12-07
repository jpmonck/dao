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
 * This asks each clip the phonetic question for its tone:
 *
 *   tone 1 → level      tone 2 → rising      tone 3 → dipping      tone 4 → falling
 *
 * The classifier lives in `lib/audio/tone-shape.ts` and is shared with the
 * generator, which renders carrier variants and keeps the take that measures
 * best. It is deliberately not `lib/pronunciation/tone-scorer`, which is tuned
 * for learner speech and would bless a clip that teaches the wrong contour.
 *
 * Measured on the corpus as originally shipped (`妈，麻，马，骂。` cut into four):
 *
 *   tone 1  68% level     tone 2  83% rise
 *   tone 3  11% dip       tone 4  68% fall
 *
 * Tone 3 was the outlier: in the list carrier 马 is non-final, where a third tone
 * is a half-third tone — a fall to low, no rise — so 马 measured as falling and
 * sounded like 骂. That is why 3→4 was the largest confusion in the drill, and
 * it was the audio, not the learner.
 *
 * Measured after carrier selection, register relabelling and the octave-tracker
 * repair (6,048 clips):
 *
 *   tone 1  75% level     tone 2  87% rise
 *   tone 3  77% usable    tone 4  82% fall
 *   overall 79.9%
 *
 * Tone 3 went from 11% to 77% usable — 47% dip and 30% low. "Usable" includes the
 * low level because a non-final third tone *is* a low level; judging shape alone
 * counted every honest half-third tone as a miss. See `applyRegister` in
 * `lib/audio/tone-shape.ts`.
 *
 * The first tone reads 75% rather than higher because the register pass is honest
 * in both directions: a first tone that sits low in its own take is relabelled
 * too, and a low first tone is the very thing that sounds like a third tone.
 *
 * These numbers are *lower* than an earlier report on the same audio — 78% overall
 * and 80% third tone — and that is a fix working, not a regression.
 * `stabiliseOctaves` used to skip the commonest tracker error because the slip
 * landed just under its threshold, and some of those misreadings read as dips.
 * See the note in `lib/pronunciation/tone-scorer.ts`.
 *
 * Exit code is always 0: this is a measurement, not a gate. The gate for
 * presence is `lib/audio/tone-voices.test.ts`, and the floor for contour shape
 * is asserted there against the takes recorded at render time.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  applyRegister,
  expectedShape,
  matchesTone,
  type ShapeReading,
  type ToneShape,
} from "@/lib/audio/tone-shape";
import { readToneShape } from "@/lib/audio/tone-shape-audio";
import { loadToneVoiceManifest } from "@/lib/audio/tone-voices";
import { decodeWavToMonoFloat32 } from "@/lib/pronunciation/tone-scorer";

const SAMPLE_RATE = 24000;

type Shape = ToneShape;

function readShape(file: string): ShapeReading | null {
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
    return readToneShape(decoded.samples, SAMPLE_RATE);
  } finally {
    fs.rmSync(wav, { force: true });
  }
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
    // Measured per talker, because register is a property of the take: a low
    // level is only low relative to that voice's own high tone.
    for (const talker of Object.keys(syllable.takes ?? {})) {
      const measured: Array<{ tone: number; reading: ShapeReading }> = [];
      for (const word of syllable.words) {
        const clip = word.audio[talker];
        if (!clip?.file) continue;
        const file = path.join("public", clip.file.replace(/^\//, ""));
        if (!fs.existsSync(file)) {
          unreadable += 1;
          continue;
        }
        const reading = readShape(file);
        if (!reading) {
          unreadable += 1;
          continue;
        }
        measured.push({ tone: word.tone, reading });
      }
      const readings = applyRegister(measured.map((entry) => entry.reading));
      measured.forEach((entry, index) => {
        const reading = readings[index];
        const row = perTone.get(entry.tone) ?? new Map<Shape, number>();
        row.set(reading.shape, (row.get(reading.shape) ?? 0) + 1);
        perTone.set(entry.tone, row);

        const stat = perTalker.get(talker) ?? { total: 0, matches: 0 };
        stat.total += 1;
        total += 1;
        if (matchesTone(entry.tone, reading)) {
          stat.matches += 1;
          matches += 1;
        }
        perTalker.set(talker, stat);
      });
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
    // The ideal contour, plus the low level a third tone legitimately becomes.
    const ok = (row.get(expectedShape(tone)) ?? 0) + (tone === 3 ? row.get("low") ?? 0 : 0);
    console.log(
      `tone ${tone}: ${((100 * ok) / n).toFixed(0)}% ${expectedShape(tone)} (n=${n}) — ` +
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
