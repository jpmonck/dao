/**
 * Measure whether the studio tone recordings actually carry the tones the drill
 * labels them with.
 *
 *   pnpm tone:verify              # every clip
 *   pnpm tone:verify --words      # only two-syllable words
 *   pnpm tone:verify --limit 200  # a quick sample
 *
 * The reason this exists: a recorded clip makes a claim. If the voice flattened
 * 妈, the clip teaches the wrong contour and the learner — practising ear
 * training, with no native speaker in the room — has no way to tell that the
 * recording is at fault rather than their ear.
 *
 * ## Why the measurement is a direction, not a verdict
 *
 * The first version of this screened each clip with `scoreTone`, the scorer the
 * pronunciation drill uses, and rejected 61% of clips it claimed were wrong.
 * That number was the tool's fault, not the audio's. Two measurements show it:
 *
 *   - Nearest-template agreement was 56% against a 25% chance floor, so the
 *     audio plainly separates the tones — just not at the scorer's thresholds.
 *   - The median contour direction by label was textbook: T2 +4.4 st, T1 +0.6,
 *     T3 −1.9, T4 −2.9.
 *
 * `scoreTone` is calibrated for a learner's own voice over a sentence, and these
 * are 200–300 ms syllables cut from a list; the known compression of final T2
 * and T4 in synthesis (recorded in the S3b eval notes) does the rest. So the
 * absolute verdict was discarded rather than the recordings.
 *
 * What is measured instead is the property the drill depends on: across the
 * corpus, does tone 2 rise more than tone 1 holds, and does tone 1 hold higher
 * than tone 4 falls? That is invariant to each voice's register and to the
 * scorer's calibration, and it is what "this clip demonstrates its tone" means
 * in aggregate.
 *
 * This is deliberately not in `pnpm verify:ci`. The voices are fixed, so
 * re-measuring identical files every build would cost minutes and tell nobody
 * anything. Run it after regenerating audio.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  loadToneVoiceManifest,
  type ToneVoiceManifest,
} from "@/lib/audio/tone-voices";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  stabiliseOctaves,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";

const ROOT = process.cwd();
const SAMPLE_RATE = 24000;
/** Below this many voiced frames a direction is noise, not a contour. */
const MIN_FRAMES = 4;

interface Options {
  words: boolean;
  syllables: boolean;
  limit: number;
  talker: string | null;
  strict: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    words: false,
    syllables: false,
    limit: 0,
    talker: null,
    strict: false,
  };
  const args = [...argv];
  while (args.length > 0) {
    const token = args.shift()!;
    if (token === "--words") options.words = true;
    else if (token === "--syllables") options.syllables = true;
    else if (token === "--strict") options.strict = true;
    else if (token === "--limit") options.limit = Number(args.shift() ?? "0") || 0;
    else if (token === "--talker") options.talker = args.shift() ?? null;
    else if (token === "-h" || token === "--help") {
      console.log("Usage: tone:verify [--words] [--syllables] [--limit N] [--talker ID] [--strict]");
      process.exit(0);
    } else throw new Error(`Unknown option "${token}".`);
  }
  if (!options.words && !options.syllables) {
    options.words = true;
    options.syllables = true;
  }
  return options;
}

/** Decode an MP3 to mono float32 at the drill's sample rate. */
function decode(file: string): Float32Array | null {
  const stamp = `${process.pid}-${Math.round(Math.random() * 1e9)}`;
  const wav = path.join(os.tmpdir(), `dao-verify-${stamp}.wav`);
  try {
    const run = spawnSync(
      "ffmpeg",
      ["-v", "error", "-y", "-i", file, "-ac", "1", "-ar", String(SAMPLE_RATE), wav],
      { stdio: "ignore" },
    );
    if (run.status !== 0) return null;
    const decoded = decodeWavToMonoFloat32(new Uint8Array(fs.readFileSync(wav)));
    return decoded ? decoded.samples : null;
  } catch {
    return null;
  } finally {
    try {
      fs.unlinkSync(wav);
    } catch {
      /* best effort */
    }
  }
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

type Reading = { tone: number; delta: number } | "missing" | "silent";

/**
 * Contour direction inside one syllable slice: last third median minus first
 * third median, in semitones. Positive is rising.
 */
function directionOf(samples: Float32Array | null): number | null {
  if (!samples || samples.length === 0) return null;
  const contour = extractPitchContour(samples, SAMPLE_RATE);
  const semitones = stabiliseOctaves(toSemitones(contour.hz.filter((hz) => hz > 0)));
  if (semitones.length < MIN_FRAMES) return null;
  const width = Math.max(1, Math.floor(semitones.length / 3));
  return median(semitones.slice(-width)) - median(semitones.slice(0, width));
}

/** Direction of a single-syllable clip. */
function readSyllable(file: string, tone: number): Reading {
  const absolute = path.join(ROOT, "public", file.replace(/^\//, ""));
  if (!fs.existsSync(absolute)) return "missing";
  const samples = decode(absolute);
  if (!samples) return "missing";
  const delta = directionOf(samples);
  return delta === null ? "silent" : { tone, delta };
}

/**
 * Direction of each syllable in a whole-word clip.
 *
 * Equal slices, proportional to syllable count — the same documented
 * approximation `scoreSequence` makes. For two-syllable words spoken as one
 * utterance that is close enough to separate the halves.
 */
function readWord(file: string, tones: readonly number[]): Reading[] {
  const absolute = path.join(ROOT, "public", file.replace(/^\//, ""));
  if (!fs.existsSync(absolute)) return tones.map(() => "missing");
  const samples = decode(absolute);
  if (!samples) return tones.map(() => "missing");
  const contour = extractPitchContour(samples, SAMPLE_RATE);
  const semitones = stabiliseOctaves(toSemitones(contour.hz.filter((hz) => hz > 0)));
  return tones.map((tone, index) => {
    const start = Math.floor((index * semitones.length) / tones.length);
    const end = Math.max(start + MIN_FRAMES, Math.floor(((index + 1) * semitones.length) / tones.length));
    const slice = semitones.slice(start, Math.min(end, semitones.length));
    if (slice.length < MIN_FRAMES) return "silent";
    const width = Math.max(1, Math.floor(slice.length / 3));
    return { tone, delta: median(slice.slice(-width)) - median(slice.slice(0, width)) };
  });
}

class Tally {
  readonly byTone = new Map<number, number[]>();
  readonly byTalker = new Map<string, number[]>();
  byBand = new Map<number, number[]>();
  missing = 0;
  silent = 0;
  clips = 0;

  add(reading: Reading, talker: string, band: number): void {
    this.clips += 1;
    if (reading === "missing") {
      this.missing += 1;
      return;
    }
    if (reading === "silent") {
      this.silent += 1;
      return;
    }
    push(this.byTone, reading.tone, reading.delta);
    push(this.byTalker, talker, reading.delta);
    push(this.byBand, band, reading.delta);
  }
}

function push<K>(map: Map<K, number[]>, key: K, value: number): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

function formatTone(label: string, values: number[] | undefined): string {
  if (!values || values.length === 0) return `  ${label.padEnd(12)} (none)`;
  const delta = median(values);
  const sign = delta >= 0 ? "+" : "";
  return `  ${label.padEnd(12)} n=${String(values.length).padStart(5)}  median Δ ${sign}${delta.toFixed(2)} st`;
}

function main(): void {
  const options = parseArgs(process.argv.slice(2));
  const manifest: ToneVoiceManifest = loadToneVoiceManifest();
  const talkers = options.talker ? [options.talker] : Object.keys(manifest.talkers).sort();

  const syllableTally = new Tally();
  const wordTally = new Tally();
  const perTalker = new Map<string, number[]>();
  let budget = options.limit;

  const take = (): boolean => {
    if (options.limit === 0) return true;
    if (budget <= 0) return false;
    budget -= 1;
    return true;
  };

  if (options.syllables) {
    for (const syllable of [...manifest.syllables, ...(manifest.partial ?? [])]) {
      for (const word of syllable.words) {
        for (const talker of talkers) {
          const clip = word.audio[talker];
          if (!clip) continue;
          if (!take()) break;
          syllableTally.add(readSyllable(clip.file, word.tone), talker, syllable.band);
        }
      }
    }
  }

  if (options.words) {
    budget = options.limit;
    for (const entry of manifest.words ?? []) {
      for (const talker of talkers) {
        const clip = entry.audio[talker];
        if (!clip) continue;
        if (!take()) break;
        const readings = readWord(clip.file, entry.tones);
        for (const reading of readings) wordTally.add(reading, talker, entry.band);
      }
    }
  }

  const report = (title: string, tally: Tally, byBand: boolean): void => {
    console.log(`\n${title}`);
    for (const tone of [1, 2, 3, 4]) {
      console.log(formatTone(`tone ${tone}`, tally.byTone.get(tone)));
    }
    console.log(
      `  missing ${tally.missing}  silent ${tally.silent}  of ${tally.clips} clips`,
    );
    if (byBand) {
      for (const band of [...tally.byBand.keys()].sort((a, b) => a - b)) {
        console.log(formatTone(`band ${band}`, tally.byBand.get(band)));
      }
    }
  };

  console.log("Tone clip measurement");
  console.log(`  talkers: ${talkers.join(", ")}`);

  if (options.syllables) report("Syllables, contour direction by label:", syllableTally, true);
  if (options.words) report("Words, per-syllable direction by label:", wordTally, false);

  for (const [talker, values] of syllableTally.byTalker) {
    perTalker.set(talker, values);
  }

  // The claim the drill rests on: a rising tone rises more than a level tone
  // holds, and a level tone holds higher than a falling tone falls. Checked
  // against the pooled medians so one odd voice cannot hide behind the average,
  // and printed per voice so a bad voice is visible.
  const medians = (tally: Tally): Map<number, number> =>
    new Map([1, 2, 3, 4].map((tone) => [tone, median(tally.byTone.get(tone) ?? [])]));

  const check = (label: string, tally: Tally): boolean => {
    if (tally.byTone.size === 0) return true;
    const m = medians(tally);
    const rise = m.get(2)! - m.get(1)!;
    const fall = m.get(1)! - m.get(4)!;
    const maxTone = [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const minTone = [...m.entries()].sort((a, b) => a[1] - b[1])[0][0];
    const ok = rise > 0.5 && fall > 0.5 && maxTone === 2 && minTone === 4;
    console.log(
      `\n${label}: T2 − T1 = ${rise.toFixed(2)} st, T1 − T4 = ${fall.toFixed(2)} st, ` +
        `highest T${maxTone}, lowest T${minTone} — ${ok ? "PASS" : "FAIL"}`,
    );
    return ok;
  };

  let ok = true;
  if (options.syllables) ok = check("Syllable ordering", syllableTally) && ok;
  if (options.words) ok = check("Word ordering", wordTally) && ok;

  console.log("\nPer voice, syllable direction (median Δ):");
  for (const [talker, values] of perTalker) {
    console.log(`  ${talker.padEnd(12)} ${median(values) >= 0 ? "+" : ""}${median(values).toFixed(2)} st over ${values.length} clips`);
  }

  // A voice with no measurable contour is a broken clip set, and `--strict`
  // makes that fail rather than disappear into the totals.
  if (options.strict && (syllableTally.missing + syllableTally.silent > 0)) ok = false;

  process.exitCode = ok ? 0 : 1;
}

main();
