/**
 * The first tone lesson: hearing four meanings that differ only in pitch.
 *
 * This is not a test. A learner who has never heard Mandarin cannot be asked to
 * identify a tone among four options — that measures luck and teaches nothing.
 * The order here is the order the ear needs: hear the whole set, hear each tone
 * alone against its contour, then discriminate two, then four. Everything is
 * drawn from recorded human talkers (the `tone-voices` corpus), because a
 * synthesized system voice would teach one timbre and call it Mandarin.
 *
 * Pure and deterministic: no audio element, no clock, no randomness. The page
 * renders it, the tests pin it, and the drill logs against it.
 */

export type FirstTone = 1 | 2 | 3 | 4;

export interface FirstToneClip {
  /** Same-origin public path, e.g. `/audio/tone-voices/<sha1>.mp3`. */
  file: string;
  talker: string;
  talkerLabel: string;
}

export interface FirstToneWord {
  tone: FirstTone;
  hanzi: string;
  pinyin: string;
  gloss: string;
  /** At least two talkers, so the sound is not tied to one voice. */
  clips: FirstToneClip[];
}

export interface FirstToneTrial {
  id: string;
  tone: FirstTone;
  hanzi: string;
  pinyin: string;
  gloss: string;
  file: string;
  talker: string;
  talkerLabel: string;
  /** Tones on offer, in display order. Always contains `tone`. */
  options: FirstTone[];
}

/** Logged point id, so the planner can fold this into `sound.tones-isolated`. */
export const FIRST_TONE_POINT = "sound.tones-isolated";

/** The contrasts that actually get confused, hardest first. */
export const FIRST_TONE_PAIRS: ReadonlyArray<readonly [FirstTone, FirstTone]> = [
  [1, 4],
  [2, 3],
  [1, 2],
  [3, 4],
  [2, 4],
  [1, 3],
];

const FOUR: FirstTone[] = [1, 2, 3, 4];

export function toneName(tone: FirstTone): string {
  return ["first tone", "second tone", "third tone", "fourth tone"][tone - 1];
}

export function tonePinyinName(tone: FirstTone): string {
  return ["一声", "二声", "三声", "四声"][tone - 1];
}

/**
 * One line a beginner can act on, not a description of a pitch curve.
 *
 * The five-level scale is the standard way tones are taught, so it is named
 * once and then dropped: what a learner needs is a physical instruction
 * ("hold a note") and the mistake it prevents.
 */
export function toneInstruction(tone: FirstTone): string {
  return [
    "High and flat. Hold it like a note you are sustaining, level, with no drift. The mistake is letting it sag into a fall.",
    "Rising. Start low and climb, as if you were asking a surprised question. The mistake is starting too high and running out of room.",
    "Low, then a shallow rise. Let the voice drop to the bottom of its range and come back up a little. The mistake is a full re-ask, which turns it into the second tone.",
    "Sharp fall from high to low, like a firm command. The mistake is softening it, which reads as a different, gentler word.",
  ][tone - 1];
}

function hash(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function byTone(words: FirstToneWord[]): Map<FirstTone, FirstToneWord> {
  const map = new Map<FirstTone, FirstToneWord>();
  for (const word of words) map.set(word.tone, word);
  return map;
}

/**
 * Build a fixed set of trials.
 *
 * Two-option trials use the confusable pairs, so a 50% chance is not a quarter
 * of the work; four-option trials offer every tone, so chance is 25%. Talkers
 * rotate on a seeded offset: the same syllable, a different mouth, which is
 * what stops the learner from learning "the tone that Xiaoxiao says".
 */
export function buildFirstToneTrials(input: {
  words: FirstToneWord[];
  count: number;
  options: 2 | 4;
  seed: number;
}): FirstToneTrial[] {
  const index = byTone(input.words);
  const count = Math.max(0, Math.floor(input.count));
  if (index.size === 0 || count === 0) return [];

  const random = hash(input.seed);
  const order = [...FOUR].sort(() => random() - 0.5);
  const trials: FirstToneTrial[] = [];

  for (let i = 0; i < count; i += 1) {
    let tone: FirstTone;
    let options: FirstTone[];
    if (input.options === 2) {
      const pair = FIRST_TONE_PAIRS[i % FIRST_TONE_PAIRS.length];
      const flip = (Math.floor(i / FIRST_TONE_PAIRS.length) + i) % 2;
      tone = flip === 0 ? pair[0] : pair[1];
      options = [...pair].sort((a, b) => a - b);
    } else {
      tone = order[i % order.length];
      options = [...FOUR];
    }

    const word = index.get(tone);
    if (!word || word.clips.length === 0) continue;
    const clip = word.clips[(input.seed + i) % word.clips.length];

    trials.push({
      id: `${input.options}-${input.seed}-${i}`,
      tone,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.gloss,
      file: clip.file,
      talker: clip.talker,
      talkerLabel: clip.talkerLabel,
      options,
    });
  }

  return trials;
}

export function gradeFirstTone(trial: FirstToneTrial, chosen: FirstTone): boolean {
  return trial.tone === chosen;
}

/**
 * The order the teaching cards appear in. Ascending, because the physical
 * instruction for each tone assumes the previous one is a settled reference.
 */
export function teachingOrder(words: FirstToneWord[]): FirstToneWord[] {
  return [...words].sort((a, b) => a.tone - b.tone);
}

/** Clips for one tone, cycled so a second listen is a different talker. */
export function clipAt(word: FirstToneWord | undefined, index: number): FirstToneClip | null {
  if (!word || word.clips.length === 0) return null;
  const offset = ((index % word.clips.length) + word.clips.length) % word.clips.length;
  return word.clips[offset];
}
