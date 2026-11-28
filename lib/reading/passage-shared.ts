/**
 * Timed graded reading: the parts both the server and the browser need.
 *
 * `reading.sentences` asks for *300 characters of graded text in four minutes at
 * 90% comprehension*, which is the rare milestone whose own bar is a behaviour a
 * browser can observe. This module holds the numbers and the types so the drill
 * can grade in the browser without importing the corpus loader, which reads the
 * filesystem and therefore cannot be bundled for a client component.
 *
 * The one decision worth stating: characters means Chinese characters, not
 * punctuation. Counting `，` and `。` — which is what the reading library's
 * `length` does, because it is measuring text size — would let a passage reach
 * the 300-character bar with 250 characters of prose and 50 of punctuation. The
 * bar is stricter here than anywhere else in the app on purpose.
 */

export const READING_SENTENCES_POINT = "reading.sentences";
/** The point id attempts are filed under; the name the evidence rule reads. */
export const READING_POINT = READING_SENTENCES_POINT;

/** The milestone's own numbers, in one place. */
export const READING_PASSAGE_CHARS = 300;
/** The shortest passage that can carry the milestone: below this it is a different test. */
export const READING_MIN_CHARS = READING_PASSAGE_CHARS;
export const READING_PASSAGE_SECONDS = 240;
/**
 * The floor is not part of the milestone; it is a check on the clock.
 *
 * The bar is an upper bound — 300 characters in four minutes — so a very fast
 * time is not disqualifying on its own. But the passage stays on screen during
 * the questions, which means a learner can start the clock, stop it at once and
 * then read the text while answering. Three hundred characters in under a minute
 * is around 300 characters a minute, which is past native speed for unfamiliar
 * prose, so a sitting under the floor says the reading did not happen on the
 * clock. It is recorded as unjudged rather than as a pass or a failure.
 */
export const READING_MIN_SECONDS = 60;

/** Ten questions, so 90% is 9 out of 10 and one careless miss is not a fail. */
export const READING_QUESTIONS = 10;
export const READING_PASS = 0.9;
/**
 * At four options, 25% of answers land by chance and two of ten is inside that
 * noise. Below it the passage was not followed, which is a real falsification.
 */
export const READING_FAIL = 0.2;

export interface ReadingQuestionView {
  id: string;
  prompt: string;
  options: string[];
  /** Index into `options`. Not hidden from the client: the drill marks itself. */
  answer: number;
  /** The sentence the answer comes from, shown after the set. */
  because: string;
  /** Words the answer turns on, checked against the passage's band at build time. */
  keyWords: string[];
}

export interface ReadingNameView {
  hanzi: string;
  pinyin: string;
  en: string;
}

export interface ReadingPassageView {
  id: string;
  title: string;
  setting: string;
  paragraphs: string[];
  /** English translation, shown only after the questions are submitted. */
  en: string;
  names: ReadingNameView[];
  /** Chinese characters only — the number the milestone's bar is measured in. */
  characters: number;
  /** Time allowed for this passage, scaled from 300 characters in four minutes. */
  allowanceMs: number;
  /** Lowest band at which the passage is readable without a glossary. */
  band: number;
  /** Coverage at bands 1–7, so the page can say why the band is what it is. */
  coverage: number[];
  questions: ReadingQuestionView[];
}

/**
 * The clock, scaled to the passage.
 *
 * 300 characters in 240 seconds is 75 characters a minute. A 340-character
 * passage is given 272 seconds, not 240: holding it to a fixed clock would make
 * the bar stricter than the milestone for longer text and looser for shorter.
 */
export function readingAllowanceMs(characters: number): number {
  const chars = Math.max(characters, 1);
  return Math.round((READING_PASSAGE_SECONDS * 1000 * chars) / READING_PASSAGE_CHARS);
}

/** The fastest a sitting can be and still be a sitting. Scaled like the clock. */
export function readingFloorMs(characters: number): number {
  const chars = Math.max(characters, 1);
  return Math.round((READING_MIN_SECONDS * 1000 * chars) / READING_PASSAGE_CHARS);
}

/**
 * Too fast to be a sitting, rather than too slow or too wrong.
 *
 * The drill needs this separately from `readingSittingMeetsBar` so it can say
 * what happened instead of only what did not.
 */
export function readingSittingTooFast(elapsedMs: number, characters: number): boolean {
  return elapsedMs < readingFloorMs(characters);
}

/** Did this sitting meet the milestone's own bar? */
export function readingSittingMeetsBar(correct: number, total: number, elapsedMs: number, allowanceMs: number): boolean {
  if (total < READING_QUESTIONS) return false;
  return correct / total >= READING_PASS && elapsedMs <= allowanceMs;
}

/** Chinese characters only. Punctuation is not text the learner has to know. */
export function countReadingCharacters(text: string): number {
  let count = 0;
  for (const character of text) {
    if (/[\u4e00-\u9fff]/.test(character)) count += 1;
  }
  return count;
}

/** `m:ss`, for a clock that is read at a glance. */
export function formatClock(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
