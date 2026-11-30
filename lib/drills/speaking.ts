/**
 * Sentence-level speaking, checked for intelligibility.
 *
 * The honest position: a webpage cannot hear your tones. What it can do is ask
 * the browser's speech recogniser to transcribe what you said and compare that
 * transcript to the line you were reading. If a recogniser trained on millions
 * of speakers resolves your sentence into the right characters, a human
 * probably would too — that is the same test a listener applies, minus the
 * patience. If it comes back as a different sentence, that is real evidence that
 * something in the delivery was not intelligible, and the alignment says where.
 *
 * It cannot tell you that your third tone was flat. It says so rather than
 * pretending. Tone accuracy has its own drill, judged from your own pitch
 * contour, at /pronounce.
 *
 * Prompts come from the authored dialogues, so the sentence is one the course
 * has actually taught.
 */
import { gradeDictation, type DictationResult } from './dictation-grade';

export interface SpeakingPrompt {
  id: string;
  band: number;
  unitId: string;
  hanzi: string;
  pinyin: string;
  en: string;
  /** Characters, punctuation excluded. */
  length: number;
  /** Turn index in the authored dialogue, used to resolve the committed clip. */
  turnIndex?: number;
  /** Committed audio for this line, or null when the clip was not generated. */
  audio?: string | null;
}

export type SpeakingVerdict = 'understood' | 'close' | 'unclear' | 'silent';

export interface SpeakingCheck {
  verdict: SpeakingVerdict;
  /** Alignment of the transcript against the target. */
  alignment: DictationResult;
  /** What the recogniser heard, for the learner to judge for themselves. */
  transcript: string;
  /** Share of target characters the recogniser heard. */
  intelligibility: number;
}

/**
 * Bands for the verdict.
 *
 * Anything at or above 80% of the characters is "understood" because a listener
 * fills small gaps from context: one dropped 的 does not stop comprehension.
 * Below half, the recogniser produced something else entirely, which is the
 * signal that matters — not the exact miss count.
 */
export const UNDERSTOOD_SHARE = 0.8;
export const CLOSE_SHARE = 0.5;

export function checkSpeaking(prompt: SpeakingPrompt, transcript: string): SpeakingCheck {
  const trimmed = transcript.trim();
  const alignment = gradeDictation({ hanzi: prompt.hanzi }, trimmed);
  const intelligibility = alignment.total === 0 ? 0 : alignment.correct / alignment.total;

  let verdict: SpeakingVerdict;
  if (trimmed.length === 0) verdict = 'silent';
  else if (intelligibility >= UNDERSTOOD_SHARE) verdict = 'understood';
  else if (intelligibility >= CLOSE_SHARE) verdict = 'close';
  else verdict = 'unclear';

  return { verdict, alignment, transcript: trimmed, intelligibility };
}

export const VERDICT_COPY: Record<SpeakingVerdict, { label: string; note: string }> = {
  understood: {
    label: 'Understood',
    note: 'A recogniser turned that into the right characters. A person listening carefully would too.',
  },
  close: {
    label: 'Partly understood',
    note: 'Much of it landed. The marked characters are where it broke down — say the line again and watch which sound is unstable.',
  },
  unclear: {
    label: 'Not understood',
    note: 'The recogniser heard a different sentence. That is worth taking seriously: slow down, and say each syllable on its own before reconnecting the line.',
  },
  silent: {
    label: 'Nothing recognised',
    note: 'Either the microphone did not pick anything up, or the recogniser could not match a single character. Check the input level first.',
  },
};

/**
 * The things a recogniser cannot judge, so the learner has to.
 *
 * Self-assessment is not a measurement and is stored as such: it is evidence for
 * the learner's own record, never presented as a score the app computed.
 */
export const SELF_CHECK = [
  { id: 'tones', label: 'Every tone came out as intended' },
  { id: 'flow', label: 'I did not stop between words' },
  { id: 'initials', label: 'The hard initials (zh, ch, sh, r, x, q, j) were clear' },
] as const;
