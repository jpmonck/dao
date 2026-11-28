/**
 * What the app is allowed to put a number on.
 *
 * The measurement decides this, not the UI. `docs/MASTER_PLAN.md` §S3b records
 * the numbers, and they are wildly different for the two things a learner can
 * say:
 *
 *  - **One syllable** is a citation form. With a calibrated voice range the
 *    speaker-space scorer names the tone 86.7% of the time on the golden set,
 *    which clears the 85% target. This is gradeable.
 *  - **A whole word** is connected speech: the last syllable is reduced, and
 *    the same scorer reaches 40.4% (v2) / 21.3% (v1). Presenting that as a grade
 *    would mean mislabelling three attempts in five, so the drill shows the
 *    contour and describes the shape instead.
 *
 * `wordTierIsGradeable()` is the single switch for that second case. It stays
 * false until the word gate is actually passed; flipping it is a deliberate,
 * measured change rather than a UI decision made in a component.
 */
import { anchorOctaves, scoreInSpeakerSpace, toChao } from "./speaker-space";
import { toSemitones } from "./tone-scorer";
import type { ToneNumber, ToneVerdict } from "./types";
import { spaceFromCalibration, type VoiceCalibration } from "./calibration";

export interface CitationGrade {
  /** 0-100, from the speaker-space distance. */
  score: number;
  verdict: ToneVerdict;
  distance: number;
  /** The learner's contour in Chao levels, for drawing against the template. */
  levels: number[];
  /** The same contour in semitones relative to their own reference. */
  semitones: number[];
}

/**
 * Words are **not** gradeable yet. The word tier reaches 40.4% with the
 * speaker-space model against an 85% target, so any number shown for a word is
 * a false grade three times in five.
 */
export function wordTierIsGradeable(): boolean {
  return false;
}

/**
 * Grade one syllable against one tone, in the learner's own calibrated space.
 *
 * The caller supplies the calibration; there is no silent fallback to a generic
 * range, because a score computed in someone else's range is exactly the
 * miscalibration this module exists to prevent. Callers that have no
 * calibration must ask for one instead of grading.
 */
export function gradeCitation(
  contourHz: ReadonlyArray<number>,
  tone: ToneNumber,
  calibration: VoiceCalibration,
): CitationGrade | null {
  const voiced = contourHz.filter((hz) => Number.isFinite(hz) && hz > 0);
  if (voiced.length < 4) return null;

  const semitones = anchorOctaves(toSemitones(voiced, calibration.referenceHz));
  if (semitones.length < 4) return null;

  const levels = toChao(semitones, spaceFromCalibration(calibration));
  const scored = scoreInSpeakerSpace(levels, [tone]);
  if (!Number.isFinite(scored.distance)) return null;

  return {
    score: scored.score,
    verdict: scored.verdict,
    distance: scored.distance,
    levels,
    semitones,
  };
}
