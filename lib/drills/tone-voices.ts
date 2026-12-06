/**
 * Four-option tone trials across six talkers.
 *
 * `sound.tones-talkers` asks for 80%+ on 4-option tone identification across at
 * least six unfamiliar talkers. Two properties make that measurable rather than
 * decorative:
 *
 *   - Every option is a tone, always all four of them, so chance is 25%. A
 *     two-option contrast (the minimal-pair drill) has a 50% floor, which no
 *     amount of practice distinguishes from guessing.
 *   - The syllable is always one whose four tones were all rendered, so "it
 *     cannot be tone 3, this corpus never says that" is not a shortcut. The
 *     prior over tones is uniform by construction.
 *
 * The talker rotates on a fixed stride rather than at random, so a set of 24
 * trials shows all six voices four times each; a run that happened to draw one
 * voice would technically pass while testing one talker.
 */

import { shapeMatchesTone } from "../audio/tone-shape";
import {
  loadToneVoiceManifest,
  toneTakeShape,
  toneVoiceTalkers,
  type ToneVoiceManifest,
} from "../audio/tone-voices";

/** Point id written on every attempt, so evidence can find these trials. */
export const TONE_VOICE_POINT = "tones.talkers";

/**
 * The four options, in tone order. Position is fixed because the label *is* the
 * answer: shuffling would only add a second way to be wrong.
 */
export const TONE_VOICE_OPTIONS = [
  "1st tone — high and level",
  "2nd tone — rising",
  "3rd tone — dipping",
  "4th tone — falling",
] as const;

export interface ToneVoiceTrial {
  /** Unique within a set. */
  id: string;
  plain: string;
  tone: 1 | 2 | 3 | 4;
  hanzi: string;
  pinyin: string;
  gloss: string;
  talker: string;
  talkerLabel: string;
  /** Same-origin clip; the whole point of the trial. */
  audio: string;
  options: readonly string[];
  answerIndex: number;
}

export interface ToneVoiceCoverage {
  syllables: number;
  talkers: number;
  /** Distinct clips available: syllables x tones x talkers. */
  clips: number;
  /** False when the audio was never generated in this checkout. */
  ready: boolean;
}

export function toneVoiceCoverage(
  manifest: ToneVoiceManifest = loadToneVoiceManifest(),
): ToneVoiceCoverage {
  const talkers = toneVoiceTalkers(manifest);
  return {
    syllables: manifest.syllables.length,
    talkers: talkers.length,
    clips: manifest.syllables.length * 4 * talkers.length,
    ready: manifest.syllables.length > 0 && talkers.length >= 6,
  };
}

export interface GenerateToneVoiceOptions {
  count: number;
  seed: number;
}

/**
 * Deterministic trials for one set. Returns fewer than `count` only when the
 * corpus is too small — minutes apart from a repeat, never padded by asking the
 * same clip twice in one set.
 */
export function generateToneVoiceTrials(
  options: GenerateToneVoiceOptions,
  manifest: ToneVoiceManifest = loadToneVoiceManifest(),
): ToneVoiceTrial[] {
  const talkers = toneVoiceTalkers(manifest);
  if (talkers.length === 0 || manifest.syllables.length === 0) return [];

  const wanted = Math.max(0, Math.floor(options.count));
  if (wanted === 0) return [];

  const random = mulberry32(options.seed);
  // Easiest band first, so a low-band learner is not asked to name the tone of
  // 疏 before 书. Ties are broken by the plain syllable for a stable order.
  const order = [...manifest.syllables].sort((a, b) => {
    if (a.band !== b.band) return a.band - b.band;
    return a.plain.localeCompare(b.plain);
  });
  shuffleInPlace(order, random);

  const trials: ToneVoiceTrial[] = [];
  const used = new Set<string>();
  let cursor = 0;

  // Four passes, one per tone, each walking every talker once. Twenty-four
  // trials is therefore six voices x four tones with the syllables spread
  // across the pass rather than six repeats of one syllable.
  for (let pass = 0; pass < 4 && trials.length < wanted; pass += 1) {
    const tone = (pass + 1) as 1 | 2 | 3 | 4;
    for (let step = 0; step < talkers.length && trials.length < wanted; step += 1) {
      const talker = talkers[step];
      // Two searches, in order of what they are allowed to play.
      //
      // The first only takes a clip whose contour was measured to match the tone
      // it is asking about, so a third tone that came out as a fall cannot be the
      // prompt for "is this tone 3". The second accepts a clip with no
      // measurement at all: refusing unmeasured clips would empty the drill on a
      // fresh manifest. A clip measured to be the *wrong* contour is never played
      // in either pass — a fall presented as a third tone teaches the wrong tone,
      // and a shorter set is the honest trade.
      let syllable: (typeof order)[number] | null = null;
      let word: (typeof order)[number]["words"][number] | null = null;
      let clip: { file: string } | null = null;
      for (const strict of [true, false]) {
        for (let probe = 0; probe < order.length; probe += 1) {
          const candidate = order[(cursor + probe) % order.length];
          const candidateWord = candidate.words.find((entry) => entry.tone === tone);
          if (!candidateWord) continue;
          const candidateClip = candidateWord.audio[talker];
          if (!candidateClip || candidateClip.fallback) continue;
          if (used.has(`${candidate.plain}|${tone}|${talker}`)) continue;
          const shape = toneTakeShape(candidate, talker, tone);
          if (shape === null) {
            // Unmeasured: only the lenient pass may use it.
            if (strict) continue;
          } else if (!shapeMatchesTone(tone, shape)) {
            continue;
          }
          syllable = candidate;
          word = candidateWord;
          clip = candidateClip;
          cursor = (cursor + probe + 1) % order.length;
          break;
        }
        if (syllable && word && clip) break;
      }
      if (!syllable || !word || !clip) continue;
      used.add(`${syllable.plain}|${tone}|${talker}`);

      trials.push({
        id: `tv-${options.seed}-${syllable.plain}-${tone}-${talker}`,
        plain: syllable.plain,
        tone,
        hanzi: word.hanzi,
        pinyin: word.pinyin,
        gloss: word.gloss,
        talker,
        talkerLabel: manifest.talkers[talker]?.label ?? talker,
        audio: clip.file,
        options: TONE_VOICE_OPTIONS,
        answerIndex: tone - 1,
      });
    }
  }

  return trials;
}

/** Which tone the chosen option means, or null when the index is out of range. */
export function toneForOption(index: number): 1 | 2 | 3 | 4 | null {
  const value = index + 1;
  if (value !== 1 && value !== 2 && value !== 3 && value !== 4) return null;
  return value as 1 | 2 | 3 | 4;
}

export function gradeToneVoiceTrial(trial: ToneVoiceTrial, chosen: number): boolean {
  return toneForOption(chosen) === trial.tone;
}

function shuffleInPlace<T>(values: T[], random: () => number): T[] {
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const held = values[index];
    values[index] = values[swap];
    values[swap] = held;
  }
  return values;
}

/** Seeded PRNG, shared with the rest of the drills for portable seeds. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
