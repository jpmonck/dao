/**
 * The scorecard, and the one repair it leaves behind.
 *
 * A scorecard that only says "3/4" teaches nothing. This one names the lines
 * that did not land, the characters inside them, and the tones those characters
 * carry — while saying plainly that a recogniser hears words, not pitch, so the
 * tones are where to listen next rather than a verdict on them.
 *
 * The repair is deliberately singular. A learner leaving with one thing to say
 * tomorrow is more likely to do it than one leaving with a list.
 */

import type { FailedCharacter, LoopVerdict, SpeakingExchange } from "./types";

export interface SpokenOutcome {
  exchangeId: string;
  unitId: string;
  promptHanzi: string;
  promptPinyin: string;
  expectedHanzi: string;
  expectedPinyin: string;
  expectedEn: string;
  verdict: LoopVerdict;
  transcript: string;
  /** Which attempt produced this outcome. The card uses the first. */
  attempt: number;
  /** True when the attempt was typed rather than spoken. */
  typed: boolean;
  failedCharacters: FailedCharacter[];
  failedTones: number[];
}

export interface SpeakingRepair {
  at: string;
  exchangeId: string;
  unitId: string;
  hanzi: string;
  pinyin: string;
  en: string;
  why: string;
  tones: number[];
  /**
   * How the failed line was produced: spoken or typed. Optional because a
   * repair written before this field existed must still parse; its provenance
   * then falls back to the practice log, and finally to `unrecorded`.
   */
  typed?: boolean;
}

export interface LoopLine {
  exchangeId: string;
  promptHanzi: string;
  expectedHanzi: string;
  expectedPinyin: string;
  expectedEn: string;
  verdict: LoopVerdict;
  transcript: string;
  typed: boolean;
  failedCharacters: FailedCharacter[];
}

export interface LoopScorecard {
  at: string;
  exchanges: number;
  understood: number;
  partial: number;
  unclear: number;
  empty: number;
  /** Understood / exchanges, over the first attempt at each line. */
  accuracy: number;
  /** True when at least one answer was spoken rather than typed. */
  spoken: boolean;
  spokenCount: number;
  typedCount: number;
  lines: LoopLine[];
  failedTones: number[];
  repair: SpeakingRepair | null;
  headline: string;
  detail: string;
  toneNote: string | null;
}

const VERDICT_LABEL: Record<LoopVerdict, string> = {
  understood: "Understood",
  partial: "Partly understood",
  unclear: "Not understood",
  empty: "Nothing recognised",
};

/** Worst first: an unclear answer is a language result; an empty one is a microphone result. */
const REPAIR_PRIORITY: Record<LoopVerdict, number> = {
  unclear: 0,
  partial: 1,
  empty: 2,
  understood: 3,
};

function toneList(tones: readonly number[]): string {
  if (tones.length === 0) return "";
  if (tones.length === 1) return `tone ${tones[0]}`;
  if (tones.length === 2) return `tones ${tones[0]} and ${tones[1]}`;
  return `tones ${tones.slice(0, -1).join(", ")} and ${tones[tones.length - 1]}`;
}

function repairFor(
  exchange: SpeakingExchange,
  outcome: SpokenOutcome,
  at: string,
): SpeakingRepair {
  const missed = outcome.failedCharacters
    .map((entry) => entry.char)
    .filter(Boolean)
    .slice(0, 6)
    .join("");
  const toneNote =
    outcome.failedTones.length > 0
      ? ` The characters that did not land carry ${toneList(outcome.failedTones)}.`
      : "";

  let why: string;
  if (outcome.verdict === "empty") {
    why = `Nothing was recognised on 「${outcome.expectedHanzi}」. That is a microphone result before it is a language result: try the same line once in a quiet room.`;
  } else if (outcome.transcript) {
    why = `Speech recognition heard 「${outcome.transcript}」 instead of 「${outcome.expectedHanzi}」${
      missed ? `, so ${missed} did not land` : ""
    }.${toneNote}`;
  } else {
    why = `「${outcome.expectedHanzi}」 did not come back as words.${toneNote}`;
  }

  return {
    at,
    exchangeId: exchange.id,
    unitId: exchange.unitId,
    hanzi: outcome.expectedHanzi,
    pinyin: outcome.expectedPinyin,
    en: outcome.expectedEn,
    why,
    tones: outcome.failedTones,
    typed: outcome.typed,
  };
}

export function scoreLoop(input: {
  exchanges: SpeakingExchange[];
  outcomes: SpokenOutcome[];
  at?: string;
}): LoopScorecard {
  const at = input.at ?? new Date().toISOString();
  const byId = new Map(input.outcomes.map((outcome) => [outcome.exchangeId, outcome]));
  const lines: LoopLine[] = [];
  let understood = 0;
  let partial = 0;
  let unclear = 0;
  let empty = 0;
  let spokenCount = 0;
  let typedCount = 0;
  const tones = new Set<number>();
  let repair: SpeakingRepair | null = null;
  let repairRank = Number.POSITIVE_INFINITY;

  for (const exchange of input.exchanges) {
    const outcome = byId.get(exchange.id);
    if (!outcome) continue;
    if (outcome.verdict === "understood") understood += 1;
    else if (outcome.verdict === "partial") partial += 1;
    else if (outcome.verdict === "unclear") unclear += 1;
    else empty += 1;
    if (outcome.typed) typedCount += 1;
    else spokenCount += 1;
    for (const tone of outcome.failedTones) tones.add(tone);

    lines.push({
      exchangeId: exchange.id,
      promptHanzi: exchange.promptHanzi,
      expectedHanzi: exchange.expectedHanzi,
      expectedPinyin: exchange.expectedPinyin,
      expectedEn: exchange.expectedEn,
      verdict: outcome.verdict,
      transcript: outcome.transcript,
      typed: outcome.typed,
      failedCharacters: outcome.failedCharacters,
    });

    // An empty transcript is a microphone result, not a language one, so it is
    // not a repair for tomorrow. It is still counted in `empty` above.
    if (outcome.verdict === "understood" || outcome.verdict === "empty") {
      continue;
    }

    const rank = REPAIR_PRIORITY[outcome.verdict];
    if (rank < repairRank) {
      repairRank = rank;
      repair = repairFor(exchange, outcome, at);
    }
  }

  const exchanges = lines.length;
  const accuracy = exchanges > 0 ? understood / exchanges : 0;
  const spoken = spokenCount > 0;
  const failedTones = [...tones].sort((left, right) => left - right);

  let headline: string;
  if (exchanges === 0) headline = "No exchanges finished.";
  else if (empty === exchanges) {
    headline =
      "Nothing was recognised. Check the microphone before reading this as a speaking result.";
  } else if (accuracy >= 0.9) headline = `Understood on ${understood} of ${exchanges} lines.`;
  else if (accuracy >= 0.5) headline = `Partly understood: ${understood} of ${exchanges} lines.`;
  else headline = `Not understood: ${understood} of ${exchanges} lines.`;

  const typedNote =
    typedCount > 0
      ? ` ${typedCount} of ${exchanges} answers were typed, so ${
          typedCount === exchanges ? "none of this run" : "that part of this run"
        } is rehearsal rather than speaking evidence.`
      : "";
  const detail = `Graded: whether speech recognition turned your first answer to each line into something the scene accepts. Not graded: tone accuracy, grammar, fluency, or whether a person would understand a different but valid answer.${typedNote}`;

  const toneNote =
    failedTones.length > 0
      ? `The characters that did not land carry ${toneList(
          failedTones,
        )}. Speech recognition hears words, not pitch, so this is where to listen next — not proof that the tone itself was wrong.`
      : null;

  return {
    at,
    exchanges,
    understood,
    partial,
    unclear,
    empty,
    accuracy,
    spoken,
    spokenCount,
    typedCount,
    lines,
    failedTones,
    repair,
    headline,
    detail,
    toneNote,
  };
}

export function verdictLabel(verdict: LoopVerdict): string {
  return VERDICT_LABEL[verdict];
}
