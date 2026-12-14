/**
 * Was that answer intelligible?
 *
 * The honest boundary is the same one the read-aloud drill draws: a browser can
 * only ask its recogniser what it heard, and compare that with a reply the
 * scene plausibly accepts. That is a real test of intelligibility — a listener
 * is doing the same thing, with more patience — but it is not a tone test, and
 * the copy everywhere says so.
 *
 * Two things this module deliberately does not do:
 *
 * 1. It does not reward a retry. The loop records the *first* answer to an
 *    exchange, so "understood after three attempts" is not understood for the
 *    purpose of a milestone.
 * 2. It does not score silence as a wrong answer. A recogniser that heard
 *    nothing tells us about the microphone, not about the learner's Mandarin.
 *    `empty` is its own verdict and never becomes evidence.
 */

import { pinyin } from "pinyin-pro";
import {
  gradeDictation,
  normaliseDraft,
  type DictationCell,
  type DictationResult,
} from "@/lib/drills/dictation-grade";
import { parsePinyin } from "@/lib/tutors/session";
import type { FailedCharacter, LoopVerdict, SpeakingExchange } from "./types";

/** Same boundary as the sentence drill: one dropped character in a long line is still understood. */
export const UNDERSTOOD_SHARE = 0.8;
/** Below half, the recogniser produced a different sentence. */
export const PARTIAL_SHARE = 0.5;

const HAN = /[\u3400-\u9fff]/;

export type MatchedBy = "accept" | "yes-no" | "name" | "pinyin" | "none";

export interface LoopCheck {
  verdict: LoopVerdict;
  /** Exactly what the recogniser resolved, trimmed. */
  transcript: string;
  /** The accepted form the verdict was measured against. */
  target: string;
  alignment: DictationResult;
  /**
   * The same answer aligned against the *full* authored line, which is what the
   * per-turn corrections point at. `alignment` may be a shorter accepted prefix
   * (「是」 for 「是，我是学生。」), and a correction list built from it would
   * mis-number the characters it does name.
   */
  diagnostic: DictationResult;
  /** Share of the best accepted target the recogniser heard, 0 to 1. */
  intelligibility: number;
  matchedBy: MatchedBy;
  /** Target characters that did not land, with the tone each carries. */
  failedCharacters: FailedCharacter[];
  /** Distinct tones among the characters that did not land. */
  failedTones: number[];
}

/** The subset of an exchange evaluation needs. Kept narrow for tests. */
export type AcceptableExchange = Pick<
  SpeakingExchange,
  "expectedHanzi" | "expectedPinyin" | "accepts" | "yesNo" | "acceptPrefix"
>;

const YES = new Set(["是", "对", "好", "好的", "行"]);
const NO = new Set(["不", "不是", "不对", "没有", "没"]);

/**
 * The same two answers typed in pinyin, for a learner who cannot type 是 yet.
 * The typed field accepts pinyin by design, so a bare "shi" has to mean the
 * same thing it does when written in characters. Each entry carries the tones
 * of its syllables, so a learner who types tones is still held to them.
 */
const YES_PINYIN: Record<string, readonly number[]> = {
  shi: [4],
  shide: [4],
  dui: [4],
  duide: [4],
  hao: [3],
  haode: [3],
  xing: [2],
};
const NO_PINYIN: Record<string, readonly number[]> = {
  bu: [4],
  bushi: [4, 4],
  budui: [4, 4],
  meiyou: [2, 3],
  mei: [2],
  buxing: [4, 2],
  bude: [2],
};

function toneMatch(heardTones: readonly number[], expected: readonly number[]): boolean {
  const typed = heardTones.some((tone) => tone !== 0);
  if (!typed) return true;
  return (
    heardTones.length === expected.length &&
    heardTones.every((tone, index) => tone === expected[index])
  );
}

/** The plain pinyin of the name-answer prefixes, computed once. */
function plainPinyinOfHanzi(hanzi: string): string | null {
  const spoken = pinyin(hanzi, { toneType: "symbol", type: "string" });
  return plainPinyin(spoken)?.plain ?? null;
}

function content(text: string): string {
  return normaliseDraft(text);
}

function hasSpeech(text: string): boolean {
  return HAN.test(text) || /[a-z0-9]/i.test(text);
}

function ratio(correct: number, total: number): number {
  return total > 0 ? Math.min(1, correct / total) : 0;
}

function verdictFor(share: number): LoopVerdict {
  if (share >= UNDERSTOOD_SHARE) return "understood";
  if (share >= PARTIAL_SHARE) return "partial";
  return "unclear";
}

/** Levenshtein distance, only for typed pinyin similarity. */
function distance(left: string, right: string): number {
  if (left === right) return 0;
  const rows = left.length + 1;
  const cols = right.length + 1;
  const table = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let row = 0; row < rows; row += 1) table[row]![0] = row;
  for (let col = 0; col < cols; col += 1) table[0]![col] = col;
  for (let row = 1; row < rows; row += 1) {
    for (let col = 1; col < cols; col += 1) {
      const same = left[row - 1] === right[col - 1] ? 0 : 1;
      table[row]![col] = Math.min(
        table[row - 1]![col - 1]! + same,
        table[row - 1]![col]! + 1,
        table[row]![col - 1]! + 1,
      );
    }
  }
  return table[rows - 1]![cols - 1]!;
}

function pinyinSimilarity(heard: string, expected: string): number {
  const longest = Math.max(heard.length, expected.length);
  return longest === 0 ? 0 : 1 - distance(heard, expected) / longest;
}

function plainPinyin(value: string): { plain: string; tones: number[] } | null {
  const parsed = parsePinyin(value);
  if (parsed) return { plain: parsed.plain, tones: parsed.tones };
  const fallback = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zü]/g, "");
  return fallback ? { plain: fallback.replace(/ü/g, "v"), tones: [] } : null;
}

/**
 * Tones carried by the expected line, one per content character when the two
 * line up. A mismatch returns null rather than guessing: a wrong tone number is
 * worse than no tone number.
 */
function tonesByCharacter(expectedHanzi: string, expectedPinyin: string): Array<number | null> {
  const characters = [...content(expectedHanzi)];
  const parsed = parsePinyin(expectedPinyin);
  if (!parsed) return characters.map(() => null);
  return characters.map((_, index) => parsed.tones[index] ?? null);
}

function failedFrom(
  alignment: DictationResult,
  expectedHanzi: string,
  expectedPinyin: string,
): { failedCharacters: FailedCharacter[]; failedTones: number[] } {
  const tones = tonesByCharacter(expectedHanzi, expectedPinyin);
  let targetIndex = 0;
  const failedCharacters: FailedCharacter[] = [];
  for (const cell of alignment.cells) {
    if (cell.status === "extra") continue;
    const index = targetIndex;
    targetIndex += 1;
    if (cell.status === "correct") continue;
    failedCharacters.push({
      char: cell.target ?? "",
      typed: cell.typed,
      tone: tones[index] ?? null,
    });
  }
  const failedTones = [
    ...new Set(
      failedCharacters
        .map((entry) => entry.tone)
        .filter((tone): tone is number => tone !== null && tone >= 1 && tone <= 4),
    ),
  ].sort((left, right) => left - right);
  return { failedCharacters, failedTones };
}

function bestHanAlignment(
  exchange: AcceptableExchange,
  transcript: string,
): { target: string; alignment: DictationResult; matchedBy: MatchedBy } {
  const heard = content(transcript);
  const targets = [
    exchange.expectedHanzi,
    ...exchange.accepts.filter((accept) => content(accept) !== content(exchange.expectedHanzi)),
  ];

  let best: { target: string; alignment: DictationResult; matchedBy: MatchedBy } | null = null;
  for (const target of targets) {
    const alignment = gradeDictation({ hanzi: target }, transcript);
    const share = ratio(alignment.correct, alignment.total);
    if (!best || share > ratio(best.alignment.correct, best.alignment.total)) {
      best = { target, alignment, matchedBy: "accept" };
    }
  }
  const fallback = best ?? {
    target: exchange.expectedHanzi,
    alignment: gradeDictation({ hanzi: exchange.expectedHanzi }, transcript),
    matchedBy: "accept" as const,
  };

  if (exchange.yesNo && (YES.has(heard) || NO.has(heard))) {
    return {
      target: heard,
      alignment: { ...fallback.alignment, correct: 1, total: 1, score: 1, exact: true },
      matchedBy: "yes-no",
    };
  }

  const prefix = exchange.acceptPrefix ? content(exchange.acceptPrefix) : "";
  if (prefix && heard.startsWith(prefix) && heard.length >= prefix.length + 1) {
    return {
      target: prefix,
      alignment: { ...fallback.alignment, correct: 1, total: 1, score: 1, exact: true },
      matchedBy: "name",
    };
  }

  return fallback;
}

export function evaluateUtterance(
  exchange: AcceptableExchange,
  transcript: string,
): LoopCheck {
  const raw = typeof transcript === "string" ? transcript.trim() : "";

  if (!hasSpeech(raw)) {
    return {
      verdict: "empty",
      transcript: raw,
      target: exchange.expectedHanzi,
      alignment: gradeDictation({ hanzi: exchange.expectedHanzi }, ""),
      diagnostic: gradeDictation({ hanzi: exchange.expectedHanzi }, ""),
      intelligibility: 0,
      matchedBy: "none",
      failedCharacters: [],
      failedTones: [],
    };
  }

  // The diagnostic alignment is always against the full authored line, so the
  // feedback names the characters that did not land even when a shorter prefix
  // was a valid answer.
  const diagnostic = gradeDictation({ hanzi: exchange.expectedHanzi }, raw);
  const diagnostics = failedFrom(diagnostic, exchange.expectedHanzi, exchange.expectedPinyin);

  if (HAN.test(raw)) {
    const best = bestHanAlignment(exchange, raw);
    const share = ratio(best.alignment.correct, best.alignment.total);
    return {
      verdict: verdictFor(share),
      transcript: raw,
      target: best.target,
      alignment: best.alignment,
      diagnostic,
      intelligibility: share,
      matchedBy: best.matchedBy,
      ...diagnostics,
    };
  }

  // Typed pinyin is a rehearsal path, but it is still worth checking: the tones
  // are visible in what was typed, which the recogniser could never tell us.
  //
  // A learner typing the clause that answers the prompt should not be marked
  // partial because the authored line had a second clause. Compare against the
  // full line and every accepted prefix, and grade the best match.
  const heard = plainPinyin(raw);
  if (!heard) {
    return {
      verdict: "unclear",
      transcript: raw,
      target: exchange.expectedHanzi,
      alignment: diagnostic,
      diagnostic,
      intelligibility: 0,
      matchedBy: "none",
      ...diagnostics,
    };
  }

  // A typed "shi" or "bu shi" is the same answer as 是 or 不是. Without this
  // the pinyin path compares one syllable with the whole authored line and
  // calls a correct reply unclear.
  const bareTones = exchange.yesNo
    ? (YES_PINYIN[heard.plain] ?? NO_PINYIN[heard.plain])
    : undefined;
  if (bareTones) {
    const tonesRight = toneMatch(heard.tones, bareTones);
    const failedTones = tonesRight
      ? diagnostics.failedTones
      : bareTones.filter(
          (tone, index) => tone >= 1 && tone <= 4 && heard.tones[index] !== tone,
        );
    return {
      verdict: tonesRight ? "understood" : "partial",
      transcript: raw,
      target: heard.plain,
      alignment: { ...diagnostic, correct: 1, total: 1, score: 1, exact: true },
      diagnostic,
      intelligibility: 1,
      matchedBy: "yes-no",
      failedCharacters: diagnostics.failedCharacters,
      failedTones: failedTones.length > 0 ? failedTones : diagnostics.failedTones,
    };
  }

  // "wo jiao David" answers 你叫什么名字? the same way 我叫大卫 does: any name
  // is plausible, so only the prefix has to match.
  const prefixPlain = exchange.acceptPrefix
    ? plainPinyinOfHanzi(exchange.acceptPrefix)
    : null;
  if (
    prefixPlain &&
    heard.plain.startsWith(prefixPlain) &&
    heard.plain.length > prefixPlain.length
  ) {
    return {
      verdict: "understood",
      transcript: raw,
      target: exchange.acceptPrefix ?? "",
      alignment: { ...diagnostic, correct: 1, total: 1, score: 1, exact: true },
      diagnostic,
      intelligibility: 1,
      matchedBy: "name",
      ...diagnostics,
    };
  }

  const candidates: Array<{ plain: string; tones: number[] }> = [];
  const authored = plainPinyin(exchange.expectedPinyin);
  if (authored) candidates.push(authored);
  for (const accept of exchange.accepts) {
    const spoken = pinyin(accept, { toneType: "symbol", type: "string" });
    const parsed = plainPinyin(spoken);
    if (parsed && !candidates.some((entry) => entry.plain === parsed.plain)) {
      candidates.push(parsed);
    }
  }

  let best: { plain: string; tones: number[]; similarity: number } | null = null;
  for (const candidate of candidates) {
    const similarity = pinyinSimilarity(heard.plain, candidate.plain);
    if (!best || similarity > best.similarity) best = { ...candidate, similarity };
  }

  if (!best) {
    return {
      verdict: "unclear",
      transcript: raw,
      target: exchange.expectedHanzi,
      alignment: diagnostic,
      diagnostic,
      intelligibility: 0,
      matchedBy: "none",
      ...diagnostics,
    };
  }

  const similarity = best.similarity;
  if (similarity < PARTIAL_SHARE) {
    return {
      verdict: "unclear",
      transcript: raw,
      target: exchange.expectedHanzi,
      alignment: diagnostic,
      diagnostic,
      intelligibility: 0,
      matchedBy: "none",
      ...diagnostics,
    };
  }

  // Toneless pinyin is honest about content and silent about tone. If tones were
  // typed, a wrong one is a partial answer, not a pass.
  const typedTones = heard.tones.some((tone) => tone !== 0);
  const tonesMatch =
    !typedTones ||
    heard.tones.length !== best.tones.length ||
    heard.tones.every((tone, index) => tone === best.tones[index]);
  const failedTones = typedTones
    ? [
        ...new Set(
          best.tones.filter(
            (tone, index) => tone >= 1 && tone <= 4 && heard.tones[index] !== tone,
          ),
        ),
      ].sort((left, right) => left - right)
    : [];

  const verdict = !tonesMatch ? "partial" : verdictFor(similarity);

  return {
    verdict,
    transcript: raw,
    target: exchange.expectedHanzi,
    alignment: diagnostic,
    diagnostic,
    intelligibility: similarity,
    matchedBy: "pinyin",
    failedCharacters: diagnostics.failedCharacters,
    failedTones: failedTones.length > 0 ? failedTones : diagnostics.failedTones,
  };
}

/** Re-exported so a scorecard can render the same cell shapes the drill uses. */
export type { DictationCell };
