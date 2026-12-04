/**
 * Recorded audio for the minimal-pair drill.
 *
 * The pair drill used to synthesise every prompt with `speechSynthesis`, which
 * is the wrong trade for the first drill a beginner meets: the voice is the
 * learner's operating system's, it is absent on many machines, and the same
 * trial sounds different on two devices. The corpus is recorded; the drill that
 * teaches tone should be too.
 *
 * `content/generated/tone-voices.json` already holds four-tone quartets in six
 * voices. The catch is that a clip says *one specific character*: substituting
 * a recording into a corpus-built trial is only safe when that character is the
 * answer. If the manifest's tone-2 syllable is 十 and the trial's prompt is 时,
 * playing the clip and marking 时 correct teaches a lie — 十 is audible, and 十
 * may even be on screen.
 *
 * So this module never grafts audio onto someone else's options. It rebuilds
 * the trial *from the recording*: the prompt is the character that was spoken,
 * and the options are the other tones of that same quartet. Audio and answer
 * come from one authored set, so they cannot disagree.
 *
 * `rebuildTrialFromRecording` returns the trial with `recorded: null` whenever
 * that cannot be done honestly — no bundle for the syllable, a missing tone, a
 * missing clip for the chosen voice — and the caller falls back to synthesis
 * for that trial only.
 */

import type { ToneVoiceManifest, ToneVoiceSyllable } from "../audio/tone-voices";
import type { TonePairItem, TonePairTrial } from "./minimal-pairs";

/** What the drill needs to play a real clip instead of synthesising one. */
export interface RecordedPrompt {
  /** Same-origin mp3 path. */
  audio: string;
  talker: string;
  talkerLabel: string;
}

/** A trial plus, when available, the recording that speaks its prompt. */
export interface RecordedTrial extends TonePairTrial {
  recorded: RecordedPrompt | null;
}

/**
 * Index of recorded syllables by tone-stripped pinyin.
 *
 * Includes the two- and three-tone bundles: the pair drill compares two tones,
 * so a missing third costs it nothing. Complete four-tone bundles are inserted
 * first and never overwritten, because they offer more options for the same
 * sound and are the ones the four-option drill uses.
 */
export function indexRecordedSyllables(
  manifest: ToneVoiceManifest,
): Map<string, ToneVoiceSyllable> {
  const map = new Map<string, ToneVoiceSyllable>();
  for (const syllable of manifest.partial ?? []) {
    if (!syllable.plain) continue;
    map.set(syllable.plain, syllable);
  }
  for (const syllable of manifest.syllables) {
    if (!syllable.plain) continue;
    map.set(syllable.plain, syllable);
  }
  return map;
}

/**
 * Which voice speaks trial `index`.
 *
 * Rotating by trial index rather than at random guarantees that a ten-trial set
 * spreads across voices instead of drawing one twice, which is the point of
 * high-variability training. When this syllable's clip for `tone` fell back to a
 * bare character in that voice — contour not separable from the list, so
 * possibly flat — the rotation moves on to the next talker rather than play a
 * clip that may teach the wrong tone.
 */
export function talkerForTrial(
  manifest: ToneVoiceManifest,
  index: number,
  syllable?: ToneVoiceSyllable,
  tone?: 1 | 2 | 3 | 4,
): string | null {
  const ids = Object.keys(manifest.talkers).sort();
  if (ids.length === 0) return null;
  const start = ((index % ids.length) + ids.length) % ids.length;

  if (!syllable || !tone) return ids[start] ?? null;
  const word = syllable.words.find((entry) => entry.tone === tone);
  if (!word) return ids[start] ?? null;

  for (let step = 0; step < ids.length; step += 1) {
    const id = ids[(start + step) % ids.length];
    const clip = word.audio[id];
    if (clip && !clip.fallback) return id;
  }
  // Every voice fell back for this tone: no clip is better than a flat one, so
  // the caller keeps the synthesised path.
  return null;
}

/**
 * Tone-stripped pinyin for a single syllable.
 *
 * `plainPinyin` in `lib/content/pinyin` handles the general case, but it is
 * shaped for words and belongs to a different layer; the drill only ever hands
 * this module a single syllable, so the narrow version is enough and keeps the
 * dependency one-way.
 */
export function plainOf(pinyin: string): string {
  const base = pinyin.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return base.replace(/[1-5]/g, "").replace(/[\s']/g, "").toLowerCase();
}

function itemFrom(
  syllable: ToneVoiceSyllable,
  tone: 1 | 2 | 3 | 4,
): TonePairItem | null {
  const word = syllable.words.find((entry) => entry.tone === tone);
  if (!word) return null;
  return {
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    plain: syllable.plain,
    key: syllable.plain,
    tones: [tone],
    band: syllable.band,
    gloss: word.gloss,
  };
}

/**
 * Rebuild `trial` from a recording, or return it with `recorded: null`.
 *
 * Only single-syllable trials are eligible: the quartet is one syllable, and
 * pretending four recorded syllables form a two-syllable word would be a new
 * lie rather than a fix. Two-syllable trials keep the synthesised path.
 */
export function rebuildTrialFromRecording(
  trial: TonePairTrial,
  recorded: Map<string, ToneVoiceSyllable>,
  manifest: ToneVoiceManifest,
  index: number,
): RecordedTrial {
  const unchanged: RecordedTrial = { ...trial, recorded: null };

  if (trial.prompt.tones.length !== 1) return unchanged;
  const tone = trial.prompt.tones[0];
  if (tone !== 1 && tone !== 2 && tone !== 3 && tone !== 4) return unchanged;

  const syllable = recorded.get(plainOf(trial.prompt.pinyin));
  if (!syllable) return unchanged;

  const promptWord = syllable.words.find((entry) => entry.tone === tone);
  if (!promptWord) return unchanged;

  const talker = talkerForTrial(manifest, index, syllable, tone);
  if (!talker) return unchanged;
  const clip = promptWord.audio[talker];
  if (!clip || clip.fallback) return unchanged;

  // Keep the option count the caller asked for, but take the options from the
  // quartet so the spoken character is on screen and is the correct answer.
  const wanted = trial.options
    .map((option) => option.tones[0])
    .filter((value): value is 1 | 2 | 3 | 4 => value === 1 || value === 2 || value === 3 || value === 4);
  const tones = [...new Set([tone, ...wanted])].slice(0, Math.max(2, trial.options.length));

  const options: TonePairItem[] = [];
  for (const optionTone of tones) {
    const item = itemFrom(syllable, optionTone);
    if (item) options.push(item);
  }
  if (options.length < 2) return unchanged;

  const correctIndex = options.findIndex((option) => option.hanzi === promptWord.hanzi);
  if (correctIndex < 0) return unchanged;

  return {
    id: `${trial.id}#rec`,
    prompt: {
      hanzi: promptWord.hanzi,
      pinyin: promptWord.pinyin,
      tones: [tone],
      gloss: promptWord.gloss,
    },
    options,
    correctIndex,
    contrast: trial.contrast,
    recorded: {
      audio: clip.file,
      talker,
      talkerLabel: manifest.talkers[talker]?.label ?? talker,
    },
  };
}

/** How many trials in a set can be played from a recording. */
export function recordedCount(trials: ReadonlyArray<RecordedTrial>): number {
  return trials.filter((trial) => trial.recorded !== null).length;
}
