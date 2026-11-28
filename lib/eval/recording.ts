/**
 * Recording and intake rules for the human tier.
 *
 * The whole of S3b is bounded by what a synthesiser chooses to realise: final
 * T2 and T4 come back 1.1 st apart with a 5.8 st spread inside each class, so no
 * target or model can separate them. Human recordings are the only way past
 * that, and this module holds the parts of the intake that must not drift
 * between the person holding the microphone and the script that accepts the
 * files.
 *
 * Two rules are load-bearing:
 *
 *  - **One item per take.** Two words in one file cannot be attributed, and the
 *    golden set's labels are only worth something if each file has exactly one.
 *  - **A take is refused, not repaired.** Trimming, normalising or de-noising
 *    changes the contour, and the contour is the measurement. A rejected take
 *    gets re-recorded.
 */
import { alignSyllables } from "@/lib/pronunciation/speaker-space";
import { extractPitchContour } from "@/lib/pronunciation/tone-scorer";
import type { GoldenItem } from "./golden";

export interface TakeAudit {
  durationS: number;
  /** Highest absolute sample, 0-1. */
  peak: number;
  voicedFrames: number;
  /**
   * Energy-valley confidence for multi-syllable items, or `null` for one
   * syllable. Low confidence is a warning, not a rejection: it means the two
   * syllables are vowel-to-vowel and the boundary is a guess.
   */
  boundaryConfidence: number | null;
  /** Empty when the take is usable. */
  issues: string[];
}

/** Below this the file is a fragment, not an utterance. */
export const MIN_TAKE_SECONDS = 0.25;
/** Above this it almost certainly holds more than one item. */
export const MAX_TAKE_SECONDS = 3.5;
/** Quieter than this and the tracker will not find a contour. */
export const MIN_PEAK = 0.05;
/** At or above this the waveform is clipped and the F0 is unreliable. */
export const CLIP_PEAK = 0.999;
/** A tone needs enough voiced frames to have a shape at all. */
export const MIN_VOICED_FRAMES = 8;
/** Boundaries below this are reported, because a shallow valley is a guess. */
export const WARN_BOUNDARY_CONFIDENCE = 0.35;

function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index]!);
    if (value > peak) peak = value;
  }
  return peak;
}

/**
 * Judge one take without changing it.
 *
 * `issues` are reasons to re-record. Boundary confidence is reported but never
 * turned into an issue, because the alternative — a forced alignment — would be
 * a different kind of guess wearing more authority.
 */
export function auditTake(samples: Float32Array, sampleRate: number, item: GoldenItem): TakeAudit {
  const issues: string[] = [];
  const durationS = sampleRate > 0 ? samples.length / sampleRate : 0;
  const peak = peakOf(samples);
  const contour = sampleRate > 0 ? extractPitchContour(samples, sampleRate) : { hz: [], times: [] };
  const voicedFrames = contour.hz.length;

  if (durationS < MIN_TAKE_SECONDS) issues.push(`too short (${durationS.toFixed(2)} s)`);
  if (durationS > MAX_TAKE_SECONDS) issues.push(`too long (${durationS.toFixed(2)} s) — one item per take`);
  if (peak < MIN_PEAK) issues.push(`too quiet (peak ${peak.toFixed(3)})`);
  if (peak >= CLIP_PEAK) issues.push("clipped — lower the input gain and re-record");
  if (voicedFrames < MIN_VOICED_FRAMES) issues.push(`no stable pitch (${voicedFrames} voiced frames)`);

  let boundaryConfidence: number | null = null;
  const syllables = item.tones.length;
  if (syllables > 1 && voicedFrames >= MIN_VOICED_FRAMES) {
    boundaryConfidence = alignSyllables(samples, sampleRate, syllables).confidence;
    if (boundaryConfidence < WARN_BOUNDARY_CONFIDENCE) {
      issues.push(
        `syllable boundary unclear (confidence ${boundaryConfidence.toFixed(2)}) — separate the syllables a little`,
      );
    }
  }

  return { durationS, peak, voicedFrames, boundaryConfidence, issues };
}

/** Where a take's audio goes, relative to `content/eval`. */
export function humanAudioPath(itemId: string): string {
  return `audio/h-${itemId}.wav`;
}

/** The id a human take uses in the human manifest, distinct from the synthetic one. */
export function humanItemId(itemId: string): string {
  return `h-${itemId}`;
}

/**
 * Take numbers are 1-based positions in the recording sheet.
 *
 * Accepts `7`, `007`, `7.wav`, `007.m4a`, `007b.m4a` for a second attempt, and a
 * bare item id like `ma1`, because whoever is holding the phone will use
 * whichever is easiest.
 */
export function takeIndexFromName(name: string, itemIds: ReadonlyArray<string>): number | null {
  const stem = name.replace(/\.[^.]+$/, "").trim().toLowerCase();
  if (stem.length === 0) return null;
  const direct = itemIds.findIndex((id) => id.toLowerCase() === stem);
  if (direct >= 0) return direct + 1;
  // A trailing letter is a second attempt at the same take: `007b` is take 7.
  const numbered = /^(\d+)[a-z]?$/.exec(stem);
  if (!numbered) return null;
  const take = Number(numbered[1]);
  if (!Number.isInteger(take) || take < 1 || take > itemIds.length) return null;
  return take;
}
