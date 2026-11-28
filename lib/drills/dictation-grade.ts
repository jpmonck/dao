/**
 * Dictation: hear a line, write it, find out exactly what you missed.
 *
 * This is the exercise the planner already asks for as milestone evidence ("30
 * characters from dictation, 90% correct") but nothing in the app could
 * produce. It is also the single most efficient use of a learner's time once
 * they can read: it tests perception, spelling, and production at once, and the
 * errors it surfaces are the ones that matter — 的/得/地, 在/再, 他/她/它.
 *
 * The grading aligns the typed text against the target instead of comparing
 * character by character, because one missing character shifts everything after
 * it and would otherwise be scored as a total failure. A substitution whose
 * pinyin matches the target is reported as a homophone error, which is the
 * difference between "you cannot hear this" and "you cannot spell this".
 */

export type DictationStatus = "correct" | "wrong" | "missing" | "extra";

export interface DictationCell {
  status: DictationStatus;
  /** The character that should be there, when the target has one. */
  target?: string;
  /** What the learner typed, when they typed something. */
  typed?: string;
  /** Pinyin of the target character, for feedback. */
  pinyin?: string;
  /** True when the learner's character has the same pinyin as the target. */
  homophone?: boolean;
}

export interface DictationResult {
  /** Correct characters divided by target characters. */
  score: number;
  correct: number;
  total: number;
  cells: DictationCell[];
  /** Cells that are wrong or missing, for the summary line. */
  mistakes: DictationCell[];
  /** Substitutions that were right in sound and wrong in character. */
  homophones: DictationCell[];
  /** True when the whole line was exactly right. */
  exact: boolean;
}

const PUNCTUATION = /[\s，。！？、；：""''（）《》…—·,\.!\?;:'"()\[\]{}\-]/g;

/** Strip everything that is not a character, so punctuation is never scored. */
export function normaliseDraft(text: string): string {
  return text.replace(PUNCTUATION, "");
}

/**
 * Levenshtein alignment over characters, returning the operations.
 *
 * Ties prefer a substitution, then a deletion, then an insertion: when a
 * learner swaps one character for another, calling it a wrong character is more
 * useful than calling it one missing and one extra.
 */
function align(typed: string[], target: string[]): DictationStatus[] {
  const rows = target.length + 1;
  const cols = typed.length + 1;
  const cost = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let row = 0; row < rows; row += 1) cost[row]![0] = row;
  for (let col = 0; col < cols; col += 1) cost[0]![col] = col;

  for (let row = 1; row < rows; row += 1) {
    for (let col = 1; col < cols; col += 1) {
      const same = target[row - 1] === typed[col - 1] ? 0 : 1;
      cost[row]![col] = Math.min(
        cost[row - 1]![col - 1]! + same,
        cost[row - 1]![col]! + 1,
        cost[row]![col - 1]! + 1,
      );
    }
  }

  const statuses: DictationStatus[] = [];
  let row = target.length;
  let col = typed.length;
  while (row > 0 || col > 0) {
    const diagonal = row > 0 && col > 0 ? cost[row - 1]![col - 1]! : Number.POSITIVE_INFINITY;
    const up = row > 0 ? cost[row - 1]![col]! : Number.POSITIVE_INFINITY;
    const left = col > 0 ? cost[row]![col - 1]! : Number.POSITIVE_INFINITY;
    const same = row > 0 && col > 0 && target[row - 1] === typed[col - 1];

    if (row > 0 && col > 0 && cost[row]![col] === diagonal + (same ? 0 : 1)) {
      statuses.push(same ? "correct" : "wrong");
      row -= 1;
      col -= 1;
      continue;
    }
    if (row > 0 && cost[row]![col] === up + 1) {
      statuses.push("missing");
      row -= 1;
      continue;
    }
    statuses.push("extra");
    col -= 1;
  }
  return statuses.reverse();
}

/** Rebuild aligned cells from the status sequence. */
function toCells(
  statuses: readonly DictationStatus[],
  typed: string[],
  target: string[],
  charPinyin: Readonly<Record<string, string>>,
): DictationCell[] {
  const cells: DictationCell[] = [];
  let row = 0;
  let col = 0;
  for (const status of statuses) {
    if (status === "correct") {
      const character = target[row]!;
      cells.push({ status, target: character, typed: typed[col], pinyin: charPinyin[character] });
      row += 1;
      col += 1;
    } else if (status === "wrong") {
      const character = target[row]!;
      const typedCharacter = typed[col]!;
      const pinyin = charPinyin[character];
      const typedPinyin = charPinyin[typedCharacter];
      cells.push({
        status,
        target: character,
        typed: typedCharacter,
        pinyin,
        homophone: Boolean(pinyin && typedPinyin && pinyin === typedPinyin),
      });
      row += 1;
      col += 1;
    } else if (status === "missing") {
      const character = target[row]!;
      cells.push({ status, target: character, pinyin: charPinyin[character] });
      row += 1;
    } else {
      cells.push({ status, typed: typed[col] });
      col += 1;
    }
  }
  return cells;
}

export interface DictationInput {
  /** The line as it should be written, punctuation included. */
  hanzi: string;
  /** Character to pinyin, for the characters this line can plausibly confuse. */
  charPinyin?: Readonly<Record<string, string>>;
}

export function gradeDictation(input: DictationInput, draft: string): DictationResult {
  const target = [...normaliseDraft(input.hanzi)];
  const typed = [...normaliseDraft(draft)];

  if (target.length === 0) {
    return {
      score: 0,
      correct: 0,
      total: 0,
      cells: [],
      mistakes: [],
      homophones: [],
      exact: false,
    };
  }

  const statuses = align(typed, target);
  const cells = toCells(statuses, typed, target, input.charPinyin ?? {});
  const correct = cells.filter((cell) => cell.status === "correct").length;
  const mistakes = cells.filter((cell) => cell.status !== "correct");
  const homophones = cells.filter((cell) => cell.homophone);

  return {
    score: correct / target.length,
    correct,
    total: target.length,
    cells,
    mistakes,
    homophones,
    exact: mistakes.length === 0,
  };
}

/**
 * Repetitions are not errors, but five listens is not dictation.
 *
 * The caller reports how many times the line was replayed so a perfect score on
 * the fifth listen is not recorded as a perfect score. The grade is honest
 * either way; this only annotates it.
 */
export function listensNote(listens: number): string | null {
  if (listens <= 1) return null;
  if (listens <= 3) return `Heard ${listens} times — that is still dictation.`;
  return `Heard ${listens} times. Past three, you are transcribing, not listening.`;
}
