/**
 * Browser-safe half of the listening drill: types, grading, and the seedable
 * PRNG. Kept out of `listening.ts` because that module reads the dialogue pack
 * from disk and must never be pulled into a client bundle.
 */

import type { HskBand } from "@/content/schema";

export type ListeningKind = "audio" | "meaning";

export interface ListeningItem {
  /** Stable within one generated set; safe as a React key. */
  id: string;
  kind: ListeningKind;
  band: HskBand;
  unitId: string;
  /** Which speaker says the line, so the UI can pick a voice. */
  speaker: "A" | "B";
  hanzi: string;
  pinyin: string;
  en: string;
  /** Three or four options; exactly one is at `answerIndex`. */
  options: string[];
  answerIndex: number;
}

export interface ListeningCoverage {
  band: HskBand;
  /** Lines available in this band after de-duplication. */
  lines: number;
  /** The most items a set can contain: one per line. */
  maxItems: number;
}

export const LISTENING_MIN_OPTIONS = 3;
export const LISTENING_MAX_OPTIONS = 4;

/** Grade by option index. Out-of-range indices are wrong, never a throw. */
export function gradeListening(item: ListeningItem, chosenIndex: number): boolean {
  return Number.isInteger(chosenIndex) && chosenIndex >= 0 && chosenIndex < item.options.length
    ? chosenIndex === item.answerIndex
    : false;
}

export function mulberry32(seed: number): () => number {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
