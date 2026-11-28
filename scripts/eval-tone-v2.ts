/**
 * Measure pitch scoring v2 (speaker space) against the same golden set v1 is
 * measured on, so the two numbers are directly comparable.
 *
 *   pnpm tone:eval:v2
 *
 * The speaker space is bootstrapped from the citation items — the closest thing
 * this set has to the calibration drill a learner does (妈麻马骂). Words are then
 * scored without ever seeing their own range.
 *
 * Result at the time of writing, against v1's citation 65.0% and words 12.8%:
 * citation 66.7%, words 23.4%. Level preservation and clip-level octave
 * anchoring each contribute; together they nearly double word agreement and
 * leave it nowhere near the 85% gate. The three reasons the rest is missing are
 * documented in `lib/pronunciation/speaker-space.ts` and
 * `docs/MASTER_PLAN.md` §S3b: half the clips are an octave out, the register
 * varies by about one Chao level within a class, and final syllables are
 * neutralised so citation templates cannot describe them.
 *
 * This script is committed so the number is reproducible and so the next
 * attempt is measured against the same baseline rather than a memory of it.
 */
import fs from "node:fs";
import path from "node:path";

import { parseGoldenSet, type GoldenItem, type LabelTone } from "@/lib/eval/golden";
import {
  decodeWavToMonoFloat32,
  extractPitchContour,
  stabiliseOctaves,
  toSemitones,
} from "@/lib/pronunciation/tone-scorer";
import {
  anchorOctaves,
  chaoLevel,
  defaultSpeakerSpace,
  scoreInSpeakerSpace,
  speakerSpaceFromContours,
  toChao,
  type SpeakerSpace,
  type ToneTargetPosition,
} from "@/lib/pronunciation/speaker-space";

const ROOT = path.join(process.cwd(), "content", "eval");
const TONES: readonly LabelTone[] = [1, 2, 3, 4];

interface Clip {
  item: GoldenItem;
  semitones: number[];
  frames: number;
}

const set = parseGoldenSet(JSON.parse(fs.readFileSync(path.join(ROOT, "tone-golden.json"), "utf8")));

// Pass 1: raw contours and a shared F0 reference, so levels are comparable
// across clips. A per-clip median would delete the very level difference the
// space exists to preserve.
const raw: Array<{ item: GoldenItem; hz: number[] }> = [];
for (const item of set.items) {
  const decoded = decodeWavToMonoFloat32(fs.readFileSync(path.join(ROOT, item.audio)));
  if (!decoded) continue;
  const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
  if (contour.hz.length < 4) continue;
  raw.push({ item, hz: contour.hz });
}

const allHz = raw.flatMap((entry) => entry.hz);
const sortedHz = [...allHz].sort((a, b) => a - b);
const referenceHz = sortedHz[Math.floor(sortedHz.length / 2)];

const clips: Clip[] = raw.map(({ item, hz }) => ({
  item,
  // Anchor whole-clip octave offsets first. Measured on this set, the same
  // voice's /ma/ comes back at 250 Hz for T1 and 137 Hz for T2 — reproducible by
  // re-synthesising the same text, so it is in the audio and not in the corpus.
  // No speaker changes register by an octave between two syllables, so the clip
  // is simply an octave out and every level comparison after it is wrong.
  semitones: stabiliseOctaves(anchorOctaves(toSemitones(hz, referenceHz))),
  frames: hz.length,
}));

const citation = clips.filter((clip) => clip.item.tones.length === 1);
const words = clips.filter((clip) => clip.item.tones.length > 1);

const measured = speakerSpaceFromContours(citation.map((clip) => clip.semitones));
const fallback = defaultSpeakerSpace();

function sequencesOf(count: number): LabelTone[][] {
  let out: LabelTone[][] = [[]];
  for (let i = 0; i < count; i++) {
    const next: LabelTone[][] = [];
    for (const prefix of out) for (const tone of TONES) next.push([...prefix, tone]);
    out = next;
  }
  return out;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/** Subtract one offset per utterance: the key comes out, the level contrast stays. */
function centreChao(levels: number[], expected: number[]): { observed: number[]; expected: number[] } {
  const observedOffset = median(levels);
  const expectedOffset = median(expected);
  return {
    observed: levels.map((value) => value - observedOffset),
    expected: expected.map((value) => value - expectedOffset),
  };
}

interface ScoreOptions {
  /** Remove one offset per utterance before comparing. */
  centre?: boolean;
  /** Which realisation of the last tone the expected path describes. */
  finalPosition?: ToneTargetPosition;
}

function evaluate(space: SpeakerSpace, subset: Clip[], options: ScoreOptions = {}) {
  const { centre = false, finalPosition } = options;
  const perTone: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const perToneTotal: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const positions: Array<{ total: number; correct: number }> = [];
  let correct = 0;
  const margins: number[] = [];
  const labelDistances: number[] = [];
  const wrongDistances: number[] = [];

  for (const clip of subset) {
    const levels = toChao(clip.semitones, space);
    if (levels.length < 2) continue;
    const label = clip.item.tones;
    const candidates = sequencesOf(label.length).map((sequence) => ({
      sequence,
      distance: scoreInSpeakerSpace(levels, sequence, { centre, finalPosition }).distance,
    }));
    const ranked = [...candidates].sort((a, b) => a.distance - b.distance);
    const labelEntry = candidates.find((entry) => entry.sequence.every((tone, i) => tone === label[i]));
    const runnerUp = ranked[0].sequence.every((tone, i) => tone === label[i]) ? ranked[1] : ranked[0];

    if (labelEntry && Number.isFinite(labelEntry.distance)) labelDistances.push(labelEntry.distance);
    if (runnerUp && Number.isFinite(runnerUp.distance)) wrongDistances.push(runnerUp.distance);
    if (labelEntry && Number.isFinite(labelEntry.distance) && Number.isFinite(runnerUp?.distance ?? NaN)) {
      margins.push(runnerUp.distance - labelEntry.distance);
    }

    const hit = label.every((tone, index) => ranked[0].sequence[index] === tone);
    if (hit) {
      correct += 1;
      perTone[label[0]] += 1;
    }
    perToneTotal[label[0]] += 1;
    label.forEach((_, index) => {
      positions[index] ??= { total: 0, correct: 0 };
      positions[index].total += 1;
      if (ranked[0].sequence[index] === label[index]) positions[index].correct += 1;
    });
  }

  const total = subset.length;
  return { total, correct, agreement: total === 0 ? 0 : correct / total, perTone, perToneTotal, positions, margins, labelDistances, wrongDistances };
}

function mean(values: number[]): number {
  return values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function report(name: string, space: SpeakerSpace, options: ScoreOptions = {}): void {
  const { centre = false, finalPosition } = options;
  const cit = evaluate(space, citation, { centre });
  const wrd = evaluate(space, words, options);
  const suffix = `${centre ? " · utterance-centred" : " · level kept"}${finalPosition ? ` · ${finalPosition} targets` : ""}`;
  console.log(`\n=== ${name}${suffix} ===`);
  console.log(`space: low ${space.lowSt.toFixed(2)} st · high ${space.highSt.toFixed(2)} st · span ${(space.highSt - space.lowSt).toFixed(2)} st · source ${space.source}`);
  console.log(`citation: ${cit.correct}/${cit.total} = ${(cit.agreement * 100).toFixed(1)}%`);
  console.log(`words:    ${wrd.correct}/${wrd.total} = ${(wrd.agreement * 100).toFixed(1)}%`);
  console.log(
    `  citation per-tone: ${TONES.map((tone) => `T${tone} ${cit.perTone[tone]}/${cit.perToneTotal[tone]}`).join(" · ")}`,
  );
  console.log(
    `  word per-position: ${wrd.positions.map((entry, index) => `#${index + 1} ${entry.correct}/${entry.total}`).join(" · ")}`,
  );
  console.log(
    `  label distance mean ${mean(wrd.labelDistances).toFixed(2)} · best-wrong mean ${mean(wrd.wrongDistances).toFixed(2)} · ` +
      `median margin ${[...wrd.margins].sort((a, b) => a - b)[Math.floor(wrd.margins.length / 2)]?.toFixed(2)}`,
  );
  console.log(
    `  citation label distance mean ${mean(cit.labelDistances).toFixed(2)} · best-wrong ${mean(cit.wrongDistances).toFixed(2)}`,
  );
}

console.log(`\nreference F0 (shared median): ${referenceHz.toFixed(0)} Hz · ${clips.length} clips`);
report("measured space", measured ?? fallback);
report("measured space", measured ?? fallback, { centre: true });
report("declared fallback space", fallback);

// Gate B: the last syllable of a word is produced phrase-finally, so grade it
// against the phrase-final realisation instead of the citation one.
report("GATE B measured space", measured ?? fallback, { finalPosition: "final" });
report("GATE B measured space", measured ?? fallback, { finalPosition: "final", centre: true });

// Where does each citation tone land in the measured space?
const space = measured ?? fallback;
console.log("\ncitation landmark levels in the measured space (middle 50% of frames):");
for (const tone of TONES) {
  const levels: number[] = [];
  for (const clip of citation.filter((entry) => entry.item.tones[0] === tone)) {
    const trimmed = clip.semitones.slice(
      Math.floor(clip.semitones.length * 0.2),
      Math.floor(clip.semitones.length * 0.8),
    );
    if (trimmed.length === 0) continue;
    const median = [...trimmed].sort((a, b) => a - b)[Math.floor(trimmed.length / 2)];
    levels.push(chaoLevel(median, space));
  }
  console.log(`  T${tone}: median level ${mean(levels).toFixed(2)} over ${levels.length} clips`);
}

/**
 * Register: the pitch a given tone is realised at, syllable by syllable.
 *
 * Same voice, same tone, same position — any spread here is *not* a tone
 * difference, and it is the noise floor any level-based model has to beat.
 */
function spread(values: number[]): string {
  if (values.length < 2) return `${mean(values).toFixed(1)} st (n=${values.length})`;
  const average = mean(values);
  const sd = Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
  return `${average.toFixed(1)} st · sd ${sd.toFixed(1)} (n=${values.length})`;
}

function stableMedian(values: number[]): number {
  const trimmed = values.slice(Math.floor(values.length * 0.2), Math.floor(values.length * 0.8));
  const sorted = [...(trimmed.length > 0 ? trimmed : values)].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

console.log("\nregister spread — same tone, same position, same voice (semitones):");
for (const tone of TONES) {
  const values = citation
    .filter((clip) => clip.item.tones[0] === tone)
    .map((clip) => stableMedian(clip.semitones));
  console.log(`  citation T${tone}: ${spread(values)}`);
}
const pairs = [...new Set(words.map((clip) => clip.item.tones.join("-")))].sort();
const pairRows = pairs.map((pair) => {
  const group = words.filter((clip) => clip.item.tones.join("-") === pair);
  const values = group.map((clip) => stableMedian(clip.semitones));
  const average = mean(values);
  const sd = values.length < 2 ? 0 : Math.sqrt(mean(values.map((value) => (value - average) ** 2)));
  return { pair, average, sd, n: values.length };
});
const allSd = pairRows.filter((row) => row.n >= 2);
console.log(
  `  words, within tone pair: mean sd ${mean(allSd.map((row) => row.sd)).toFixed(1)} st over ${allSd.length} pairs ` +
    `(a Chao level is ${((space.highSt - space.lowSt) / 4).toFixed(1)} st in this space)`,
);
for (const row of pairRows) {
  if (row.n < 2) continue;
  console.log(`    ${row.pair}: ${row.average.toFixed(1)} st · sd ${row.sd.toFixed(1)} (n=${row.n})`);
}

/**
 * Does the second syllable carry its tone at all?
 *
 * If the last syllable of a word were only a declination ramp, every final tone
 * would fall by the same amount and no target could ever separate them. Splitting
 * each two-syllable word at its midpoint and measuring the *net change* across
 * the second half asks that directly, without fitting anything: the tones differ
 * only if these means differ.
 */
console.log("\nsecond-syllable net change by final tone (semitones, midpoint split):");
for (const tone of TONES) {
  const values: number[] = [];
  for (const clip of words.filter((entry) => entry.item.tones[entry.item.tones.length - 1] === tone)) {
    const half = Math.floor(clip.semitones.length / 2);
    const tail = clip.semitones.slice(half);
    if (tail.length < 3) continue;
    values.push(tail[tail.length - 1] - tail[0]);
  }
  const sd = values.length < 2 ? 0 : Math.sqrt(mean(values.map((value) => (value - mean(values)) ** 2)));
  console.log(`  final T${tone}: ${mean(values) >= 0 ? "+" : ""}${mean(values).toFixed(1)} st · sd ${sd.toFixed(1)} (n=${values.length})`);
}
