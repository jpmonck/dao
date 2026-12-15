/**
 * The two things worth fixing before saying the line again.
 *
 * A long line can miss six characters, and marking all six is accurate but not
 * teachable: the learner leaves with no order of work. This module names at most
 * two, in the order they appear, so "say it again" has something specific to
 * change.
 *
 * What it will not do:
 *
 *  - Invent a correction the recogniser did not observe. If nothing was heard,
 *    the answer is a microphone result and the list is empty — the UI already
 *    says that, and a made-up character error would contradict it.
 *  - Correct a line that was understood. A different-but-valid answer is not a
 *    mistake, and "understood with two notes" reads as a fail.
 *  - Rank by tone. A recogniser hears words, not pitch, so a tone is offered as
 *    where to listen next, never as a diagnosis.
 *  - Correct an answer that was a different sentence. Below half of the line,
 *    the useful correction is the model line, not two characters of it.
 */

import type { LoopCheck } from "./evaluate";

export interface Correction {
  /**
   * 1-based index over the line's *content* characters — punctuation is not
   * counted, because the aligner does not align it and the UI highlights cells.
   */
  position: number;
  /** The expected character. */
  hanzi: string;
  /** Its tone, when the expected pinyin parsed cleanly. */
  tone: number | null;
  /** What the recogniser put there instead, if it produced anything. */
  heard: string | null;
  /** One sentence, plain, about this character only. */
  note: string;
}

export interface Corrections {
  items: Correction[];
  /** Failed characters beyond the two shown, so the UI can say there are more. */
  more: number;
  /** Why the list is empty, when it is. */
  withheld: "understood" | "nothing-heard" | "different-answer" | "none" | null;
}

export const MAX_CORRECTIONS = 2;

export function correctionsFor(
  check: LoopCheck,
  limit: number = MAX_CORRECTIONS,
): Corrections {
  if (check.verdict === "understood") {
    return { items: [], more: 0, withheld: "understood" };
  }
  if (check.verdict === "empty") {
    return { items: [], more: 0, withheld: "nothing-heard" };
  }
  if (check.verdict === "unclear") {
    // Below half the line landed, so these are not the two hardest characters
    // of an otherwise sound answer — the answer was a different sentence. Naming
    // its first two characters teaches nothing; the authored line, which the UI
    // already shows, is the correction.
    return { items: [], more: 0, withheld: "different-answer" };
  }

  // Walk the *diagnostic* alignment, not the verdict alignment: the latter may
  // be a shorter accepted prefix, and a correction list numbered against it
  // would point at the wrong character. `failedCharacters` is built from this
  // same diagnosis, so its k-th entry carries the tone of this loop's k-th
  // miss. `extra` cells are what the learner said that the line does not
  // contain; they do not advance the target.
  const perCharacter: Correction[] = [];
  let targetIndex = 0;
  let missIndex = 0;
  for (const cell of check.diagnostic.cells) {
    if (cell.status === "extra") continue;
    targetIndex += 1;
    if (cell.status === "correct") continue;
    const failed = check.failedCharacters[missIndex];
    missIndex += 1;
    const hanzi = cell.target || failed?.char || "";
    if (!hanzi) continue;
    const heard = cell.status === "wrong" && cell.typed && cell.typed !== hanzi ? cell.typed : null;
    perCharacter.push({
      position: targetIndex,
      hanzi,
      tone: failed?.tone ?? null,
      heard,
      note: heard
        ? `Speech recognition heard 「${heard}」 where ${hanzi} belongs.`
        : `Speech recognition did not produce ${hanzi} at all.`,
    });
  }

  const cap = Math.max(1, limit);
  const items = perCharacter.slice(0, cap);
  return {
    items,
    more: Math.max(0, perCharacter.length - items.length),
    withheld: items.length === 0 ? "none" : null,
  };
}
