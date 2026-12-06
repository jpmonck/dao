import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
  ToneVoiceManifest,
  ToneVoiceSyllable,
  ToneVoiceWordEntry,
} from "@/lib/audio/tone-voices";
import type { TonePairItem, TonePairTrial } from "@/lib/drills/minimal-pairs";
import {
  attachWordRecording,
  indexRecorded,
  indexRecordedSyllables,
  indexRecordedWords,
  plainOf,
  recordedCount,
  rebuildTrial,
  rebuildTrialFromRecording,
  talkerForTrial,
  talkerForWord,
} from "./tone-pair-audio";

/**
 * The risk this module carries is not "no audio"; it is audio that disagrees
 * with the answer. A clip saying 十 next to an option marked 时 is a worse
 * failure than silence, so most of these tests are about refusing.
 */

const TALKERS: Record<string, { gender: string; label: string }> = {
  t1: { gender: "female", label: "Talker One" },
  t2: { gender: "male", label: "Talker Two" },
};

function syllable(
  plain: string,
  entries: Array<[1 | 2 | 3 | 4, string, string]>,
): ToneVoiceSyllable {
  return {
    plain,
    band: 1,
    words: entries.map(([tone, hanzi, pinyin]) => ({
      tone,
      hanzi,
      pinyin,
      gloss: `${hanzi} gloss`,
      audio: {
        t1: { file: `/audio/tone-voices/${plain}-${tone}-t1.mp3`, bytes: 100 },
        t2: { file: `/audio/tone-voices/${plain}-${tone}-t2.mp3`, bytes: 100 },
      },
    })),
  };
}

function manifestOf(syllables: ToneVoiceSyllable[]): ToneVoiceManifest {
  return { generatedAt: "2026-12-04T00:00:00.000Z", provider: "test", talkers: TALKERS, syllables };
}

/** A two-syllable word recorded whole, one utterance per voice. */
function wordEntry(
  hanzi: string,
  pinyin: string,
  tones: Array<1 | 2 | 3 | 4>,
  overrides: Record<string, { file: string; bytes: number; fallback?: boolean }> = {},
): ToneVoiceWordEntry {
  return {
    hanzi,
    pinyin,
    plain: plainOf(pinyin),
    tones,
    band: 1,
    audio: {
      t1: { file: `/audio/tone-voices/${hanzi}-t1.mp3`, bytes: 100 },
      t2: { file: `/audio/tone-voices/${hanzi}-t2.mp3`, bytes: 100 },
      ...overrides,
    },
  };
}

function wordTrial(
  prompt: TonePairItem,
  options: TonePairItem[],
): TonePairTrial {
  return {
    id: "word-1",
    prompt: {
      hanzi: prompt.hanzi,
      pinyin: prompt.pinyin,
      tones: prompt.tones,
      gloss: prompt.gloss,
    },
    options,
    correctIndex: options.findIndex((option) => option.hanzi === prompt.hanzi),
    contrast: "same-syllable",
  };
}

function two(hanzi: string, pinyin: string, tones: Array<1 | 2 | 3 | 4>): TonePairItem {
  return { hanzi, pinyin, plain: plainOf(pinyin), key: plainOf(pinyin), tones, band: 1, gloss: "" };
}

function item(hanzi: string, pinyin: string, tone: 1 | 2 | 3 | 4): TonePairItem {
  return { hanzi, pinyin, plain: plainOf(pinyin), key: plainOf(pinyin), tones: [tone], band: 1, gloss: "" };
}

function trialWith(prompt: TonePairItem, options: TonePairItem[]): TonePairTrial {
  return {
    id: "trial-1",
    prompt: {
      hanzi: prompt.hanzi,
      pinyin: prompt.pinyin,
      tones: prompt.tones,
      gloss: prompt.gloss,
    },
    options,
    correctIndex: options.findIndex((option) => option.hanzi === prompt.hanzi),
    contrast: "same-syllable",
  };
}

const MA = syllable("ma", [
  [1, "妈", "mā"],
  [2, "麻", "má"],
  [3, "马", "mǎ"],
  [4, "骂", "mà"],
]);

describe("plainOf", () => {
  it("strips tone marks, spacing and apostrophes", () => {
    assert.equal(plainOf("mā"), "ma");
    assert.equal(plainOf("lǎo shī"), "laoshi");
    assert.equal(plainOf("xi'an"), "xian");
    assert.equal(plainOf("ma4"), "ma");
  });
});

describe("talkerForTrial", () => {
  it("rotates deterministically across the roster", () => {
    const manifest = manifestOf([MA]);
    const ids = [0, 1, 2, 3].map((index) => talkerForTrial(manifest, index));
    assert.deepEqual(ids, ["t1", "t2", "t1", "t2"]);
  });

  it("returns null when no voice exists", () => {
    const manifest = manifestOf([MA]);
    manifest.talkers = {};
    assert.equal(talkerForTrial(manifest, 0), null);
  });

  it("skips a voice whose clip fell back to a bare character", () => {
    // A flat contour teaches the wrong tone, so the rotation moves on rather
    // than play the clip.
    const flagged = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    flagged.words[1].audio.t1 = { file: "/x.mp3", bytes: 1, fallback: true };
    assert.equal(talkerForTrial(manifestOf([flagged]), 0, flagged, 2), "t2");
  });

  it("declines entirely when every voice fell back for that tone", () => {
    const flagged = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    flagged.words[1].audio.t1 = { file: "/x.mp3", bytes: 1, fallback: true };
    flagged.words[1].audio.t2 = { file: "/y.mp3", bytes: 1, fallback: true };
    assert.equal(talkerForTrial(manifestOf([flagged]), 0, flagged, 2), null);
  });

  it("prefers a take whose prompt tone was measured to match", () => {
    // Rotation would say t1. t1's second tone was measured as a fall, so
    // playing it as the prompt for "tone 2" teaches the wrong contour; the
    // matching voice is chosen instead.
    const measured = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    measured.takes = {
      t1: { carrier: "plain", matched: 2, shapes: "level,fall,fall,fall" },
      t2: { carrier: "plain", matched: 3, shapes: "level,rise,dip,fall" },
    };
    assert.equal(talkerForTrial(manifestOf([measured]), 0, measured, 2), "t2");
  });

  it("returns null rather than play a clip measured as another tone", () => {
    // With no matching voice, the honest answer is the synthesised path, not a
    // measured fall presented as a second tone.
    const measured = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    measured.takes = {
      t1: { carrier: "plain", matched: 2, shapes: "level,fall,fall,fall" },
      t2: { carrier: "plain", matched: 1, shapes: "level,fall,fall,fall" },
    };
    assert.equal(talkerForTrial(manifestOf([measured]), 0, measured, 2), null);
  });

  it("still accepts a take that was never measured", () => {
    // A fresh manifest has no shapes yet; refusing those would empty the drill.
    const unmeasured = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    assert.equal(talkerForTrial(manifestOf([unmeasured]), 0, unmeasured, 2), "t1");
  });
});

describe("indexRecordedSyllables", () => {
  it("includes two- and three-tone bundles for the pair drill", () => {
    // The pair drill compares two tones, so a missing third costs it nothing.
    const twoTone = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
    ]);
    const manifest = manifestOf([MA]);
    manifest.partial = [twoTone];
    const index = indexRecordedSyllables(manifest);
    assert.equal(index.size, 1);
    // The complete bundle wins, because it offers more options for the sound.
    assert.equal(index.get("ma")!.words.length, 4);
  });

  it("uses a partial bundle when that is all there is", () => {
    const twoTone = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
    ]);
    const manifest = manifestOf([]);
    manifest.partial = [twoTone];
    const index = indexRecordedSyllables(manifest);
    assert.equal(index.get("ma")!.words.length, 2);
  });
});

describe("rebuildTrialFromRecording", () => {
  const recorded = indexRecordedSyllables(manifestOf([MA]));
  const manifest = manifestOf([MA]);

  it("replaces a corpus trial with the recorded quartet", () => {
    // The corpus trial says 麻 but its options came from somewhere else; after
    // the rebuild the spoken character must be the marked answer.
    const trial = trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]);
    const result = rebuildTrialFromRecording(trial, recorded, manifest, 0);

    assert.notEqual(result.recorded, null);
    assert.equal(result.recorded!.audio, "/audio/tone-voices/ma-2-t1.mp3");
    assert.equal(result.prompt.hanzi, "麻");
    assert.equal(result.options[result.correctIndex].hanzi, "麻");
  });

  it("never plays a clip for a character that is not the answer", () => {
    // 时 is tone 2 of "shi"; the recording for "shi" tone 2 is 十. Substituting
    // would play 十 while marking 时 correct, so this must refuse.
    const shiBundle = syllable("shi", [
      [1, "诗", "shī"],
      [2, "十", "shí"],
      [3, "使", "shǐ"],
      [4, "是", "shì"],
    ]);
    const index = indexRecordedSyllables(manifestOf([shiBundle]));
    const trial = trialWith(item("时", "shí", 2), [item("时", "shí", 2), item("使", "shǐ", 3)]);

    const result = rebuildTrialFromRecording(trial, index, manifestOf([shiBundle]), 0);
    // It does rebuild — but the prompt becomes 十, the character actually
    // spoken, and 十 is the correct option. No mismatch is possible.
    assert.equal(result.recorded?.audio, "/audio/tone-voices/shi-2-t1.mp3");
    assert.equal(result.prompt.hanzi, "十");
    assert.equal(result.options[result.correctIndex].hanzi, "十");
  });

  it("leaves a two-syllable trial on the synthesised path", () => {
    const trial = trialWith(item("老师", "lǎo shī", 3), [item("老师", "lǎo shī", 3)]);
    trial.prompt.tones = [3, 1];
    const result = rebuildTrialFromRecording(trial, recorded, manifest, 0);
    assert.equal(result.recorded, null);
    assert.equal(result.prompt.hanzi, "老师");
  });

  it("leaves a syllable with no recording alone", () => {
    const trial = trialWith(item("好", "hǎo", 3), [item("好", "hǎo", 3), item("号", "hào", 4)]);
    const result = rebuildTrialFromRecording(trial, recorded, manifest, 0);
    assert.equal(result.recorded, null);
    assert.equal(result.options.length, 2);
  });

  it("keeps the requested option count", () => {
    const four = trialWith(item("麻", "má", 2), [
      item("妈", "mā", 1),
      item("麻", "má", 2),
      item("马", "mǎ", 3),
      item("骂", "mà", 4),
    ]);
    assert.equal(rebuildTrialFromRecording(four, recorded, manifest, 0).options.length, 4);

    const two = trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]);
    assert.equal(rebuildTrialFromRecording(two, recorded, manifest, 0).options.length, 2);
  });

  it("picks a different voice on the next trial", () => {
    const trial = trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]);
    const first = rebuildTrialFromRecording(trial, recorded, manifest, 0);
    const second = rebuildTrialFromRecording(trial, recorded, manifest, 1);
    assert.notEqual(first.recorded!.audio, second.recorded!.audio);
    assert.equal(second.recorded!.talkerLabel, "Talker Two");
  });

  it("refuses a neutral-tone prompt", () => {
    const trial = trialWith(item("吗", "ma", 0 as unknown as 1), [item("吗", "ma", 0 as unknown as 1)]);
    trial.prompt.tones = [0];
    assert.equal(rebuildTrialFromRecording(trial, recorded, manifest, 0).recorded, null);
  });

  it("refuses when the chosen voice is missing a clip", () => {
    const holed = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
      [3, "马", "mǎ"],
      [4, "骂", "mà"],
    ]);
    delete holed.words[1].audio.t1;
    const index = indexRecordedSyllables(manifestOf([holed]));
    const trial = trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]);
    const result = rebuildTrialFromRecording(trial, index, manifestOf([holed]), 0);
    // It moves to the voice that has the clip rather than synthesising or
    // playing a hole.
    assert.equal(result.recorded?.talker, "t2");
  });

  it("uses a two-tone bundle, offering both tones", () => {
    const twoTone = syllable("ma", [
      [1, "妈", "mā"],
      [2, "麻", "má"],
    ]);
    const manifest = manifestOf([]);
    manifest.partial = [twoTone];
    const index = indexRecordedSyllables(manifest);
    const trial = trialWith(item("麻", "má", 2), [
      item("妈", "mā", 1),
      item("麻", "má", 2),
      item("马", "mǎ", 3),
      item("骂", "mà", 4),
    ]);
    const result = rebuildTrialFromRecording(trial, index, manifest, 0);
    assert.equal(result.recorded !== null, true);
    // Only the recorded tones appear, so nothing on screen goes unvoiced.
    assert.equal(result.options.length, 2);
    assert.deepEqual(result.options.map((o) => o.tones[0]).sort(), [1, 2]);
    assert.equal(result.options[result.correctIndex].hanzi, "麻");
  });
});

describe("attachWordRecording", () => {
  const KE_YI = wordEntry("可以", "kěyǐ", [3, 3]);
  const manifest = (): ToneVoiceManifest => ({ ...manifestOf([MA]), words: [KE_YI] });

  it("attaches the whole-word clip and leaves the options alone", () => {
    // The clip is the prompt, so nothing on screen needs rebuilding: the options
    // are text and are never played.
    const trial = wordTrial(two("可以", "kěyǐ", [3, 3]), [
      two("可以", "kěyǐ", [3, 3]),
      two("刻意", "kèyì", [4, 4]),
    ]);
    const result = attachWordRecording(trial, indexRecordedWords(manifest()), manifest(), 0);
    assert.equal(result.recorded?.audio, "/audio/tone-voices/可以-t1.mp3");
    assert.equal(result.options.length, 2);
    assert.equal(result.correctIndex, 0);
    assert.equal(result.prompt.hanzi, "可以");
  });

  it("refuses a word that speaks a different tone sequence", () => {
    // Same characters, different label: marking against a contour nobody spoke.
    const trial = wordTrial(two("可以", "kěyǐ", [2, 3]), [
      two("可以", "kěyǐ", [2, 3]),
      two("刻意", "kèyì", [4, 4]),
    ]);
    const result = attachWordRecording(trial, indexRecordedWords(manifest()), manifest(), 0);
    assert.equal(result.recorded, null);
  });

  it("refuses a word that was never recorded", () => {
    const trial = wordTrial(two("刻意", "kèyì", [4, 4]), [
      two("可以", "kěyǐ", [3, 3]),
      two("刻意", "kèyì", [4, 4]),
    ]);
    assert.equal(
      attachWordRecording(trial, indexRecordedWords(manifest()), manifest(), 0).recorded,
      null,
    );
  });

  it("refuses a clip flagged as a bare-character fallback", () => {
    const flagged = wordEntry("可以", "kěyǐ", [3, 3], {
      t1: { file: "/a.mp3", bytes: 1, fallback: true },
      t2: { file: "/b.mp3", bytes: 1, fallback: true },
    });
    const m: ToneVoiceManifest = { ...manifestOf([MA]), words: [flagged] };
    const trial = wordTrial(two("可以", "kěyǐ", [3, 3]), [two("可以", "kěyǐ", [3, 3])]);
    assert.equal(attachWordRecording(trial, indexRecordedWords(m), m, 0).recorded, null);
  });

  it("refuses a clip that was never written", () => {
    // A failed synthesis leaves bytes 0; playing it is a 404 in the learner's
    // ear, which is worse than the synthesised fallback.
    const missing = wordEntry("可以", "kěyǐ", [3, 3], {
      t1: { file: "/a.mp3", bytes: 0 },
      t2: { file: "/b.mp3", bytes: 0 },
    });
    const m: ToneVoiceManifest = { ...manifestOf([MA]), words: [missing] };
    const trial = wordTrial(two("可以", "kěyǐ", [3, 3]), [two("可以", "kěyǐ", [3, 3])]);
    assert.equal(attachWordRecording(trial, indexRecordedWords(m), m, 0).recorded, null);
  });

  it("rotates past a voice with no clip", () => {
    const partial = wordEntry("可以", "kěyǐ", [3, 3]);
    delete (partial.audio as Record<string, unknown>).t1;
    const m: ToneVoiceManifest = { ...manifestOf([MA]), words: [partial] };
    assert.equal(talkerForWord(m, 0, partial), "t2");
  });
});

describe("rebuildTrial", () => {
  it("routes one syllable to the quartet path", () => {
    const m = manifestOf([MA]);
    const index = indexRecorded(m);
    const result = rebuildTrial(
      trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]),
      index,
      m,
      0,
    );
    assert.equal(result.recorded?.talker, "t1");
    assert.equal(result.prompt.hanzi, "麻");
  });

  it("routes two syllables to the whole-word path", () => {
    const m: ToneVoiceManifest = { ...manifestOf([MA]), words: [wordEntry("可以", "kěyǐ", [3, 3])] };
    const result = rebuildTrial(
      wordTrial(two("可以", "kěyǐ", [3, 3]), [two("可以", "kěyǐ", [3, 3])]),
      indexRecorded(m),
      m,
      0,
    );
    assert.equal(result.recorded?.audio, "/audio/tone-voices/可以-t1.mp3");
  });

  it("leaves a longer trial synthesised rather than guessing", () => {
    const m = manifestOf([MA]);
    const three = wordTrial(two("办公室", "bàngōngshì", [4, 1, 4]), [
      two("办公室", "bàngōngshì", [4, 1, 4]),
    ]);
    assert.equal(rebuildTrial(three, indexRecorded(m), m, 0).recorded, null);
  });
});

describe("recordedCount", () => {
  it("counts only trials with a clip", () => {
    const index = indexRecordedSyllables(manifestOf([MA]));
    const manifest = manifestOf([MA]);
    const withClip = rebuildTrialFromRecording(
      trialWith(item("麻", "má", 2), [item("麻", "má", 2), item("马", "mǎ", 3)]),
      index,
      manifest,
      0,
    );
    const withoutClip = rebuildTrialFromRecording(
      trialWith(item("好", "hǎo", 3), [item("好", "hǎo", 3), item("号", "hào", 4)]),
      index,
      manifest,
      1,
    );
    assert.equal(recordedCount([withClip, withoutClip]), 1);
  });
});
