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

import { shapeMatchesTone } from "../audio/tone-shape";
import {
  toneTakeShape,
  type ToneVoiceClip,
  type ToneVoiceManifest,
  type ToneVoiceSyllable,
  type ToneVoiceWordEntry,
} from "../audio/tone-voices";
import type { TonePairItem, TonePairTrial } from "./minimal-pairs";

/**
 * Whether a manifest entry can be played.
 *
 * Two ways it cannot: the file was never written (a failed synthesis leaves
 * `bytes: 0`, and playing it is a 404), or the list would not cut and the clip
 * is a bare character whose contour may be flat. Both are absences, not
 * errors — the caller synthesises instead and the page says so.
 */
function playable(clip: ToneVoiceClip | undefined): clip is ToneVoiceClip {
  return Boolean(clip && clip.bytes > 0 && !clip.fallback);
}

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
 * Everything the pair drill can play from a recording.
 *
 * Kept as one object so a caller cannot pass the syllable index and forget the
 * word index — the failure would be silent, and would look like "this band has
 * no recordings" rather than like a bug.
 */
export interface RecordedIndex {
  syllables: Map<string, ToneVoiceSyllable>;
  words: Map<string, ToneVoiceWordEntry>;
}

export function indexRecorded(manifest: ToneVoiceManifest): RecordedIndex {
  return {
    syllables: indexRecordedSyllables(manifest),
    words: indexRecordedWords(manifest),
  };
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
 * Index of whole-word recordings by the exact written word.
 *
 * Keyed by hanzi, not pinyin: the clip is one specific utterance, and the only
 * safe match is the characters that were actually rendered. Keying by pinyin
 * would let 时 borrow 十's recording, which is the homophone lie the quartet
 * design exists to prevent.
 */
export function indexRecordedWords(
  manifest: ToneVoiceManifest,
): Map<string, ToneVoiceWordEntry> {
  const map = new Map<string, ToneVoiceWordEntry>();
  for (const word of manifest.words ?? []) {
    if (!word.hanzi) continue;
    map.set(word.hanzi, word);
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

  // Prefer a take whose prompt tone was measured to match the tone, then a take
  // with no measurement at all. A take measured to be the wrong contour is never
  // used in either tier: a fall played as a third tone teaches the wrong tone.
  // Rotation decides the order within each tier, so a set still spreads across
  // voices.
  for (const requireShape of [true, false]) {
    for (let step = 0; step < ids.length; step += 1) {
      const id = ids[(start + step) % ids.length];
      const clip = word.audio[id];
      if (!playable(clip)) continue;
      const shape = toneTakeShape(syllable, id, tone);
      if (shape === null) {
        // Unmeasured: only the lenient tier may use it.
        if (requireShape) continue;
      } else if (!shapeMatchesTone(tone, shape)) {
        continue;
      }
      return id;
    }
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
  if (!playable(clip)) return unchanged;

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

/**
 * Attach a whole-word recording to a two-syllable trial.
 *
 * A word needs no rebuilding: the recording *is* the prompt, so the options
 * stay exactly as the corpus wrote them and only the audio changes. That is
 * also why the match is on the written word rather than on the syllables — the
 * clip speaks these two characters and nothing else.
 *
 * The guard on tones matters because the same characters can be drilled under a
 * different label after sandhi; if the label and the recording disagree, the
 * learner would be marked against a contour nobody spoke.
 */
export function attachWordRecording(
  trial: TonePairTrial,
  words: Map<string, ToneVoiceWordEntry>,
  manifest: ToneVoiceManifest,
  index: number,
): RecordedTrial {
  const unchanged: RecordedTrial = { ...trial, recorded: null };
  if (trial.prompt.tones.length !== 2) return unchanged;

  const word = words.get(trial.prompt.hanzi);
  if (!word || word.tones.length !== 2) return unchanged;
  if (word.tones[0] !== trial.prompt.tones[0]) return unchanged;
  if (word.tones[1] !== trial.prompt.tones[1]) return unchanged;

  const scoreable = trial.prompt.tones.filter(
    (tone): tone is 1 | 2 | 3 | 4 => tone === 1 || tone === 2 || tone === 3 || tone === 4,
  );
  if (scoreable.length !== 2) return unchanged;

  const talker = talkerForWord(manifest, index, word);
  if (!talker) return unchanged;
  const clip = word.audio[talker];
  if (!playable(clip)) return unchanged;

  return {
    ...trial,
    recorded: {
      audio: clip.file,
      talker,
      talkerLabel: manifest.talkers[talker]?.label ?? talker,
    },
  };
}

/**
 * Which voice speaks word `index`, skipping voices with no usable clip.
 *
 * Same rotation as the syllable path, so a ten-trial set still spreads across
 * the six voices rather than favouring whichever was rendered first.
 */
export function talkerForWord(
  manifest: ToneVoiceManifest,
  index: number,
  word: ToneVoiceWordEntry,
): string | null {
  const ids = Object.keys(manifest.talkers).sort();
  if (ids.length === 0) return null;
  const start = ((index % ids.length) + ids.length) % ids.length;
  for (let step = 0; step < ids.length; step += 1) {
    const id = ids[(start + step) % ids.length];
    const clip = word.audio[id];
    if (playable(clip)) return id;
  }
  return null;
}

/**
 * The one entry point the drill should use.
 *
 * Dispatches on the prompt's syllable count so a caller cannot pick the wrong
 * half of the index and quietly get synthesised audio for a band that has
 * recordings.
 */
export function rebuildTrial(
  trial: TonePairTrial,
  index: RecordedIndex,
  manifest: ToneVoiceManifest,
  position: number,
): RecordedTrial {
  if (trial.prompt.tones.length === 1) {
    return rebuildTrialFromRecording(trial, index.syllables, manifest, position);
  }
  if (trial.prompt.tones.length === 2) {
    return attachWordRecording(trial, index.words, manifest, position);
  }
  return { ...trial, recorded: null };
}
