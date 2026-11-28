/**
 * Grading and constants for the connected-speech tone transcription.
 *
 * Client-safe: no imports, no filesystem. The phrase bank and the audio manifest
 * are read on the server in `sandhi.ts`; the drill receives finished items.
 */

/**
 * `sound.connected-speech` asks you to transcribe the tones of an unseen
 * eight-syllable phrase at natural speed, 75%+ correct.
 *
 * This drill measures that, with one thing deliberately left out: tone sandhi.
 * The phrase set contains no 一, no 不 and no third-tone + third-tone adjacency,
 * because the synthesizer's handling of those rules cannot be verified from here
 * — and an unverifiable "right answer" is exactly the kind of quiet error the
 * atlas exists to avoid. Neutral tones and natural-rate delivery are in.
 *
 * So the record can rule the milestone out and never clear it. Below the floor,
 * transcribing an eight-syllable phrase at speed is not happening, and the
 * sandhi detail cannot rescue that.
 */
export const SANDHI_POINT = "sandhi.transcribe";

/** Phrases in the set. Three quarters of twelve is the milestone's 75%. */
export const SANDHI_ITEMS = 12;
export const SANDHI_PASS = 0.75;
/** Half is well above the 25% floor of a four-option sequence. */
export const SANDHI_FAIL = 0.5;

/** Tone names for the legend. 0 is the neutral tone. */
export const TONE_NAMES: Record<number, string> = {
  1: "high level",
  2: "rising",
  3: "dipping",
  4: "falling",
  0: "neutral",
};

export interface SandhiGrade {
  correct: boolean;
  verdict: "correct" | "wrong" | "empty";
  expected: string;
  chosen: string | null;
  /** How many syllables were wrong in a chosen option. */
  distance: number | null;
}

/** Render a tone sequence for display: "1 · 1 · 3 · 4". */
export function formatTones(tones: readonly number[]): string {
  return tones.join(" · ");
}

/** Syllables where two sequences differ. */
export function toneDistance(left: readonly number[], right: readonly number[]): number {
  const length = Math.max(left.length, right.length);
  let distance = 0;
  for (let index = 0; index < length; index += 1) {
    if ((left[index] ?? 0) !== (right[index] ?? 0)) distance += 1;
  }
  return distance;
}

/**
 * Grade one choice.
 *
 * Never throws: an out-of-range index is "no answer". The `distance` is what the
 * feedback shows — "one syllable off" is a different piece of information from
 * "wrong", and it is the reason the distractor set differs by single tones.
 */
export function gradeSandhi(
  item: { tones: readonly number[]; options: readonly (readonly number[])[]; answerIndex: number },
  chosenIndex: number | null | undefined,
): SandhiGrade {
  const expected = formatTones(item.tones);
  const index =
    typeof chosenIndex === "number" &&
    Number.isInteger(chosenIndex) &&
    chosenIndex >= 0 &&
    chosenIndex < item.options.length
      ? chosenIndex
      : null;

  if (index === null) {
    return { correct: false, verdict: "empty", expected, chosen: null, distance: null };
  }

  const chosen = item.options[index] ?? [];
  const correct = index === item.answerIndex;
  return {
    correct,
    verdict: correct ? "correct" : "wrong",
    expected,
    chosen: formatTones(chosen),
    distance: correct ? 0 : toneDistance(chosen, item.tones),
  };
}
