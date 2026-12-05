/**
 * Lay the lesson timeline out over the audio that will actually play.
 *
 * `build-lesson.ts` gives every segment a duration before any audio exists: the
 * text length at a speaking rate, or a hand-written slot for the words that get
 * a pause after them. That estimate is fine for pacing a script and wrong as a
 * schedule. Measured against the rendered clips for HSK 1 unit 1, 33 of 63
 * recorded segments were longer than their slot and 28 were shorter, by up to
 * 3.7 s. The player advances on the timeline and stops the clip at every
 * segment boundary, so:
 *
 * - a clip longer than its slot is cut off mid-syllable — 你好 is 1.39 s in a
 *   0.70 s slot, so the learner hears 你 and the start of 好, then silence;
 * - a clip shorter than its slot leaves dead air where the next line should be.
 *
 * The fix is to trust the file over the estimate. A segment that has a recorded
 * clip is grown to fit it, plus a breath of gap, and everything after it shifts
 * by the same amount. Nothing is ever shortened: the estimate carries the pause
 * the script asked for, and taking that away would rush a learner who is
 * repeating the line.
 *
 * Segments without a clip keep their estimate. They are spoken by the browser
 * when it has a voice, and there is no file length to trust.
 */
import type { AudioSegment } from "./types";

/** Air between the end of a clip and the start of the next line. */
export const CLIP_GAP_MS = 250;

export interface FitOptions {
  /** audioKey -> clip length in milliseconds. */
  durations: Readonly<Record<string, number>>;
  /** audioKey -> playable URL; a segment needs both to be considered recorded. */
  audio: Readonly<Record<string, string>>;
  gapMs?: number;
}

export interface FitResult {
  segments: AudioSegment[];
  /** Segments whose slot was grown to fit the file. */
  extended: number;
  /** Milliseconds added in total. */
  addedMs: number;
}

export function fitSegmentsToAudio(
  segments: ReadonlyArray<AudioSegment>,
  options: FitOptions,
): FitResult {
  const gap = Math.max(0, options.gapMs ?? CLIP_GAP_MS);
  let shift = 0;
  let extended = 0;

  const fitted = segments.map((segment) => {
    const key = segment.audioKey;
    const clipMs =
      key && options.audio[key] ? options.durations[key] : undefined;
    const wanted =
      clipMs !== undefined && Number.isFinite(clipMs) ? Math.round(clipMs) + gap : 0;

    const durationMs = Math.max(segment.durationMs, wanted);
    if (durationMs > segment.durationMs) extended += 1;

    const next: AudioSegment = {
      ...segment,
      atMs: segment.atMs + shift,
      durationMs,
    };
    shift += durationMs - segment.durationMs;
    return next;
  });

  return { segments: fitted, extended, addedMs: shift };
}

/**
 * The same fit applied to the section markers, which are plain ranges.
 *
 * Sections are only ever used for labels and for jumping, so they take the
 * final timeline rather than their own arithmetic: reading them from the fitted
 * segments keeps the two from disagreeing after a long clip pushes a line out
 * of the section it was written in.
 */
export function fitSectionsToSegments<T extends { id: string; startMs: number; endMs: number }>(
  sections: ReadonlyArray<T>,
  segments: ReadonlyArray<AudioSegment>,
): T[] {
  return sections.map((section) => {
    const members = segments.filter((segment) => segment.section === section.id);
    if (members.length === 0) return { ...section };
    const startMs = Math.min(...members.map((segment) => segment.atMs));
    const endMs = Math.max(
      ...members.map((segment) => segment.atMs + Math.max(0, segment.durationMs)),
    );
    return { ...section, startMs, endMs };
  });
}
