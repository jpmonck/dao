/**
 * What the app says next, without a model.
 *
 * The branch is the whole difference between this and a read-aloud drill:
 *
 *   understood  -> the scene continues with its authored next line
 *   partial     -> the app says the prompt again and shows the target
 *   unclear     -> the same, with the target revealed
 *   empty       -> the microphone gets the blame, not the learner
 *   second miss -> the scene moves on and the line becomes the repair
 *
 * Every line here is authored (the prompt, the next turn of the same dialogue,
 * or nothing), so the vocabulary constraint is satisfied by construction rather
 * than by prompting a model and hoping.
 */

import type { LoopCheck } from "./evaluate";
import type { AppTurn, SpeakingExchange } from "./types";

export interface ScriptedTurnInput {
  exchange: SpeakingExchange;
  check: LoopCheck;
  /** Attempts already made on this exchange, including the one being graded. */
  attempt: number;
  index: number;
  total: number;
}

export function scriptedTurn({
  exchange,
  check,
  attempt,
  index,
  total,
}: ScriptedTurnInput): AppTurn {
  const next = index + 1 < total ? index + 1 : null;

  if (check.verdict === "understood") {
    if (next === null) {
      return {
        branch: "close",
        hanzi: null,
        pinyin: null,
        en: "That was the last exchange. The scorecard is below.",
        audio: null,
        showModel: false,
        next: null,
      };
    }
    return {
      branch: "advance",
      hanzi: exchange.followUpHanzi,
      pinyin: exchange.followUpPinyin,
      en: exchange.followUpHanzi
        ? `Understood. The app replies: ${(exchange.followUpEn ?? "the next line in the scene").replace(
            /[.!?]+$/,
            "",
          )}.`
        : "Understood. The next scene starts below.",
      audio: exchange.followUpAudio,
      showModel: false,
      next,
    };
  }

  const canRetry = attempt < 2;
  if (canRetry) {
    return {
      branch: "repair",
      hanzi: exchange.promptHanzi,
      pinyin: exchange.promptPinyin,
      en:
        check.verdict === "empty"
          ? "Nothing reached the recogniser. Check the microphone, or type the answer. The line is repeated below."
          : "Not quite understood. The app says the same line again; the answer you were aiming for is below.",
      audio: exchange.promptAudio,
      showModel: true,
      next: index,
    };
  }

  if (next === null) {
    return {
      branch: "close",
      hanzi: null,
      pinyin: null,
      en: "We will come back to that line in the repair. That was the last exchange.",
      audio: null,
      showModel: true,
      next: null,
    };
  }

  return {
    branch: "move-on",
    hanzi: exchange.followUpHanzi,
    pinyin: exchange.followUpPinyin,
    en: exchange.followUpHanzi
      ? `We will come back to that line. The scene continues: ${exchange.followUpEn ?? ""}`.trim()
      : "We will come back to that line. The next scene starts below.",
    audio: exchange.followUpAudio,
    showModel: true,
    next,
  };
}
