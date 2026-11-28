/**
 * Score a written character against its shape, and say what is wrong with it.
 *
 * The rule this replaces: `WritingCanvas` marked every attempt correct as long
 * as a pixel had been drawn, while drawing the character underneath to trace.
 * That is not a writing drill, and a score that cannot be wrong is worse than no
 * score at all.
 *
 * What is here is deliberately modest and honest. It compares the *form* of the
 * ink to the form of the character. It does not check stroke order, stroke
 * count, or which direction each stroke went; those need a stroke database this
 * repo does not have, and claiming them would be the same lie in a new costume.
 *
 * The measure is chamfer distance in grid cells (32 cells across the character
 * box, so one cell is about 3% of the frame): the mean distance from each of the
 * character's ink cells to the nearest written ink, the same in reverse, and the
 * ninth-decile distance forwards, which is what catches a shape that is wrong by
 * a little nearly everywhere. Bands were set from measurements, below.
 */
import { GRID, bestChamferError, countInk, writingDistance, type InkMask } from "./mask";

export type WritingVerdict = "match" | "close" | "off";

export interface WritingScore {
  /** 0–100, monotone in the distance. Convenience only; the verdict is the result. */
  score: number;
  verdict: WritingVerdict;
  /** Combined distance in grid cells. Bands are defined on this. */
  distance: number;
  /** Mean cells from the character's ink to the writing. */
  missing: number;
  /** Mean cells from the writing's ink to the character. */
  extra: number;
  /** Ninth-decile cells from the character's ink to the writing. */
  far: number;
  reasons: string[];
  /** The ink that was judged, so the UI can draw what was actually scored. */
  ink: InkMask;
}

/**
 * Band edges, in cells, measured on the cases in `score.test.ts` (with the
 * one-cell pen tolerance, and the terms weighted 0.4 / 0.4 / 0.2):
 *
 *   exact copy                            0.00
 *   drawn 20% smaller, or +a stray tick   0.21
 *   a real attempt at 人, written narrow   0.40
 *   a circle drawn for a square           0.80
 *   a scribble across the whole square    1.00
 *   three of four edges                   1.34
 *   one of four edges                     6.06
 *
 * Accepted attempts sit at or below 0.40 and rejected ones at 0.80 or above, so
 * the bands are placed in that gap rather than on either cluster.
 */
export const MATCH_DISTANCE = 0.5;
export const CLOSE_DISTANCE = 0.75;

/** Below this the learner drew a mark, not a character. */
export const MIN_INK_CELLS = 4;

/**
 * Map distance to a 0–100 number whose ranges line up with the bands, so a
 * verdict of "match" never shows a failing-looking score. Piecewise linear:
 * 100–80 inside the match band, 79–55 inside close, then down to zero.
 */
export function scoreFromDistance(distance: number): number {
  if (!Number.isFinite(distance)) return 0;
  if (distance <= MATCH_DISTANCE) return Math.round(100 - 20 * (distance / MATCH_DISTANCE));
  if (distance <= CLOSE_DISTANCE) {
    const share = (distance - MATCH_DISTANCE) / (CLOSE_DISTANCE - MATCH_DISTANCE);
    return Math.round(79 - 24 * share);
  }
  const decay = Math.min(1, (distance - CLOSE_DISTANCE) / 2.5);
  return Math.round(Math.max(0, 54 * (1 - decay)));
}

export function scoreWriting(target: InkMask, drawn: InkMask): WritingScore {
  const cells = countInk(drawn);

  if (cells === 0) {
    return {
      score: 0,
      verdict: "off",
      distance: Infinity,
      missing: Infinity,
      extra: Infinity,
      far: Infinity,
      reasons: ["Nothing was drawn."],
      ink: drawn,
    };
  }
  if (cells < MIN_INK_CELLS) {
    return {
      score: 0,
      verdict: "off",
      distance: Infinity,
      missing: Infinity,
      extra: Infinity,
      far: Infinity,
      reasons: ["That is a mark rather than a character. Write the whole thing before checking."],
      ink: drawn,
    };
  }

  const { missing, extra, far } = bestChamferError(target, drawn);
  const distance = writingDistance({ missing, extra, far });
  const score = scoreFromDistance(distance);

  const verdict: WritingVerdict =
    distance <= MATCH_DISTANCE ? "match" : distance <= CLOSE_DISTANCE ? "close" : "off";

  const reasons: string[] = [];
  if (verdict !== "match") {
    if (missing > CLOSE_DISTANCE) {
      reasons.push("Large parts of the character are missing. Check the pieces you left out.");
    }
    if (extra > CLOSE_DISTANCE) {
      reasons.push("A lot of the ink does not belong to this character. Look at the strokes you added.");
    }
    if (far > 2.5 && missing <= CLOSE_DISTANCE) {
      reasons.push("Part of the character is in the wrong position or the wrong shape.");
    }
    if (reasons.length === 0) {
      reasons.push("The parts are there but the proportions are off. Compare the size of each part.");
    }
  }

  return { score, verdict, distance, missing, extra, far, reasons, ink: drawn };
}

/** One line for the result card. */
export function describeWriting(result: WritingScore): string {
  if (!Number.isFinite(result.distance)) return "Not scored: there was no character to compare.";
  switch (result.verdict) {
    case "match":
      return "That is the character. Write it once more from memory to fix it.";
    case "close":
      return "Nearly there. One part is off — the note below says which.";
    default:
      return "Not yet. Look at the character, then try again without the shape in front of you.";
  }
}

export { GRID };
