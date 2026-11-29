/**
 * How far a learner is from passing speaking.survival with the loop.
 *
 * The browser reads the practice log directly, so this must not import the
 * atlas graph or the content pack. Latest answer per prompt wins: a later loop
 * can regress an earlier pass, and a retry inside one loop is not written at
 * all (see `SpeakingLoop`), so the count cannot be lifted by repetition.
 */

import { distinctProgress, type PracticeAttempt } from "@/lib/drills/local-log";
import {
  SPEAKING_CONVERSATION_LINES,
  SPEAKING_CONVERSATION_PASS,
  SPEAKING_CONVERSATION_POINT,
} from "./constants";

export interface SpeakingProgress {
  /** Distinct prompts answered at least once, spoken only. */
  items: number;
  understood: number;
  required: number;
  missing: number;
  rate: number;
  /** Twelve distinct prompts at 90%+ understood. */
  passed: boolean;
}

export function speakingProgress(log: ReadonlyArray<PracticeAttempt>): SpeakingProgress {
  const progress = distinctProgress(
    log,
    "speaking",
    SPEAKING_CONVERSATION_POINT,
    SPEAKING_CONVERSATION_LINES,
  );
  return {
    items: progress.items,
    understood: progress.correct,
    required: SPEAKING_CONVERSATION_LINES,
    missing: progress.missing,
    rate: progress.rate,
    passed:
      progress.items >= SPEAKING_CONVERSATION_LINES &&
      progress.rate >= SPEAKING_CONVERSATION_PASS,
  };
}
