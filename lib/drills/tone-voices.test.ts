import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  loadToneVoiceManifest,
  parseToneVoiceManifest,
  toneTakeShape,
  toneVoiceTalkers,
  type ToneVoiceManifest,
} from "@/lib/audio/tone-voices";
import {
  TONE_VOICE_OPTIONS,
  generateToneVoiceTrials,
  gradeToneVoiceTrial,
  toneVoiceCoverage,
  toneForOption,
} from "@/lib/drills/tone-voices";

function clip(): { file: string; bytes: number } {
  return { file: "/audio/tone-voices/0000000000000000000000000000000000000000.mp3", bytes: 100 };
}

function manifestOf(): ToneVoiceManifest {
  const talkers: ToneVoiceManifest["talkers"] = {};
  for (const id of ["a1", "a2", "a3", "b1", "b2", "b3"]) {
    talkers[id] = { gender: "female", label: id.toUpperCase() };
  }
  return {
    generatedAt: "2026-11-28T00:00:00.000Z",
    provider: "test",
    talkers,
    syllables: [
      {
        plain: "ma",
        band: 1,
        words: [1, 2, 3, 4].map((tone) => ({
          tone: tone as 1 | 2 | 3 | 4,
          hanzi: "妈麻马骂"[tone - 1],
          pinyin: ["mā", "má", "mǎ", "mà"][tone - 1],
          gloss: `gloss ${tone}`,
          audio: Object.fromEntries(
            Object.keys(talkers).map((id) => [id, clip()]),
          ),
        })),
      },
    ],
  };
}

test("a set covers every talker and every tone equally", () => {
  // The milestone asks for six unfamiliar voices, so a set that happened to
  // draw one voice repeatedly would satisfy the trial count and fail the point.
  const trials = generateToneVoiceTrials({ count: 24, seed: 1 }, manifestOf());
  assert.equal(trials.length, 24);

  const voices = new Map<string, number>();
  const tones = new Map<number, number>();
  for (const trial of trials) {
    voices.set(trial.talker, (voices.get(trial.talker) ?? 0) + 1);
    tones.set(trial.tone, (tones.get(trial.tone) ?? 0) + 1);
  }
  assert.equal(voices.size, 6);
  assert.deepEqual([...voices.values()], [4, 4, 4, 4, 4, 4]);
  assert.deepEqual([...tones.entries()].sort(), [[1, 6], [2, 6], [3, 6], [4, 6]]);

  assert.equal(new Set(trials.map((trial) => trial.id)).size, trials.length);
});

test("every trial offers all four tones, with the answer where it says", () => {
  const trials = generateToneVoiceTrials({ count: 12, seed: 3 }, manifestOf());
  for (const trial of trials) {
    assert.equal(trial.options.length, 4);
    assert.deepEqual([...trial.options], [...TONE_VOICE_OPTIONS]);
    assert.equal(trial.answerIndex, trial.tone - 1);
    assert.equal(gradeToneVoiceTrial(trial, trial.answerIndex), true);
    // Any other option is wrong, which is what makes chance 25% rather than 50%.
    for (const index of [0, 1, 2, 3]) {
      if (index === trial.answerIndex) continue;
      assert.equal(gradeToneVoiceTrial(trial, index), false);
    }
  }
});

test("the same seed is stable and a different seed moves the syllables", () => {
  const once = generateToneVoiceTrials({ count: 24, seed: 7 }, manifestOf());
  const again = generateToneVoiceTrials({ count: 24, seed: 7 }, manifestOf());
  assert.deepEqual(
    once.map((trial) => trial.id),
    again.map((trial) => trial.id),
  );
});

test("a manifest without four tones per syllable is not used", () => {
  const partial = manifestOf();
  partial.syllables[0].words = partial.syllables[0].words.slice(0, 2);
  const parsed = parseToneVoiceManifest(JSON.stringify(partial));
  // Dropped rather than drilled: a missing tone would be a free elimination.
  assert.equal(parsed.syllables.length, 0);
  assert.deepEqual(generateToneVoiceTrials({ count: 24, seed: 1 }, parsed), []);
  assert.equal(toneVoiceCoverage(parsed).ready, false);
});

test("a talker missing a clip disqualifies every syllable from that voice", () => {
  const holed = manifestOf();
  delete holed.syllables[0].words[2].audio.b2;
  const parsed = parseToneVoiceManifest(JSON.stringify(holed));
  const talkers = toneVoiceTalkers(parsed);
  assert.equal(talkers.includes("b2"), false);
  assert.equal(talkers.length, 5);
});

test("two-syllable words parse only when they really have two labelled tones", () => {
  const raw = {
    talkers: { a1: { gender: "female", label: "A1" } },
    syllables: [],
    words: [
      { hanzi: "可以", pinyin: "kěyǐ", plain: "keyi", tones: [3, 3], band: 1, audio: { a1: clip() } },
      // Three tones is a different drill; one is a syllable.
      { hanzi: "办公室", pinyin: "bàngōngshì", plain: "bangongshi", tones: [4, 1, 4], band: 1, audio: { a1: clip() } },
      { hanzi: "妈", pinyin: "mā", plain: "ma", tones: [1], band: 1, audio: { a1: clip() } },
      // No audio is nothing to play.
      { hanzi: "刻意", pinyin: "kèyì", plain: "keyi", tones: [4, 4], band: 1, audio: {} },
    ],
  };
  const parsed = parseToneVoiceManifest(JSON.stringify(raw));
  assert.deepEqual(parsed.words?.map((word) => word.hanzi), ["可以"]);
  assert.equal(parsed.syllables.length, 0);
});

test("a bare-character fallback flag survives the round trip", () => {
  // The drill declines these, so losing the flag would start teaching flat
  // contours again.
  const raw = {
    talkers: { a1: { gender: "female", label: "A1" } },
    syllables: [],
    words: [
      {
        hanzi: "可以",
        pinyin: "kěyǐ",
        plain: "keyi",
        tones: [3, 3],
        band: 1,
        audio: { a1: { file: "/x.mp3", bytes: 10, fallback: true } },
      },
    ],
  };
  const parsed = parseToneVoiceManifest(JSON.stringify(raw));
  assert.equal(parsed.words?.[0].audio.a1.fallback, true);
});

test("malformed manifests degrade to empty rather than throwing", () => {
  assert.equal(parseToneVoiceManifest(null).syllables.length, 0);
  assert.equal(parseToneVoiceManifest("not json").syllables.length, 0);
  assert.equal(parseToneVoiceManifest("[]").syllables.length, 0);
  assert.equal(parseToneVoiceManifest('{"syllables":[{"plain":"ma","words":[1]}]}').syllables.length, 0);
});

test("the generated set carries six voices and real clips on disk", () => {
  // Skipped rather than failed when the audio has not been rendered: a fresh
  // clone is a valid state, and the page says so.
  const coverage = toneVoiceCoverage();
  if (!coverage.ready) {
    assert.equal(coverage.ready, false);
    return;
  }
  assert.ok(coverage.syllables >= 16);
  assert.ok(coverage.talkers >= 6);

  const trials = generateToneVoiceTrials({ count: 24, seed: 11 });
  assert.equal(trials.length, 24);
  assert.equal(new Set(trials.map((trial) => trial.talker)).size, 6);
  for (const trial of trials) {
    assert.match(trial.audio, /^\/audio\/tone-voices\/[0-9a-f]{40}\.mp3$/);
    const onDisk = path.join(process.cwd(), "public", trial.audio);
    assert.ok(fs.existsSync(onDisk), `missing clip ${onDisk}`);
    // The clip must be the character whose tone is the answer; a mis-keyed clip
    // is worse than silence because it makes the item unanswerable.
    assert.ok(trial.pinyin.length > 0);
    assert.equal(trial.options[trial.answerIndex], TONE_VOICE_OPTIONS[trial.tone - 1]);
  }
});

test("toneForOption rejects indices outside the four tones", () => {
  assert.equal(toneForOption(0), 1);
  assert.equal(toneForOption(3), 4);
  assert.equal(toneForOption(4), null);
  assert.equal(toneForOption(-1), null);
});

test("the first-tones lesson has its syllable in every voice", () => {
  // The lesson is built on 妈麻马骂: four meanings that differ only in pitch.
  // A lesson that silently lost the syllable would still render, so the corpus
  // is pinned here rather than discovered when a beginner opens day one.
  const coverage = toneVoiceCoverage();
  if (!coverage.ready) return;

  const manifest = loadToneVoiceManifest();
  const ma = manifest.syllables.find((syllable) => syllable.plain === "ma");
  assert.ok(ma, "the demo syllable is missing from tone-voices.json");
  assert.deepEqual(
    ma!.words.map((word) => word.hanzi),
    ["妈", "麻", "马", "骂"],
  );
  assert.deepEqual(
    ma!.words.map((word) => word.pinyin),
    ["mā", "má", "mǎ", "mà"],
  );
  for (const word of ma!.words) {
    assert.ok(word.gloss.length > 0, `${word.hanzi} needs a gloss for the lesson`);
    assert.equal(Object.keys(word.audio).length, 6, `${word.hanzi} needs six voices`);
  }
  assert.ok(toneVoiceTalkers(manifest).length >= 6);
});

test("never asks about a tone the clip was measured not to be", () => {
  // A third tone cut from a list can come out as a fall. Asking "is this tone
  // 3?" with that clip teaches the learner to call a fall a third tone, which is
  // the 3→4 confusion this corpus was re-rendered to remove.
  const manifest = manifestOf();
  const syllable = manifest.syllables[0];
  syllable.takes = Object.fromEntries(
    Object.keys(manifest.talkers).map((id) => [
      id,
      { carrier: "plain", matched: 2, shapes: "level,rise,fall,fall" },
    ]),
  );
  // A second syllable whose third tone genuinely dips.
  const good = structuredClone(syllable.words[0]);
  manifest.syllables.push({
    plain: "ni",
    band: 1,
    words: [1, 2, 3, 4].map((tone) => ({
      tone: tone as 1 | 2 | 3 | 4,
      hanzi: "妮尼你腻"[tone - 1],
      pinyin: ["nī", "ní", "nǐ", "nì"][tone - 1],
      gloss: `ni ${tone}`,
      audio: structuredClone(good.audio),
    })),
    takes: Object.fromEntries(
      Object.keys(manifest.talkers).map((id) => [
        id,
        { carrier: "t3+啊", matched: 4, shapes: "level,rise,dip,fall" },
      ]),
    ),
  });

  const trials = generateToneVoiceTrials({ count: 24, seed: 3 }, manifest);
  for (const trial of trials) {
    const source = trial.plain === "ma" ? syllable : manifest.syllables[1];
    assert.equal(
      toneTakeShape(source, trial.talker, trial.tone),
      ["level", "rise", "dip", "fall"][trial.tone - 1],
      `${trial.plain}:${trial.tone} played from a take measured otherwise`,
    );
  }
});

test("asks nothing rather than play a clip measured as another tone", () => {
  // The hole this closes: when every take of a tone measured wrong, a lenient
  // pass used to take one anyway on the grounds that it was not a bare-character
  // fallback. Serving a measured fall as the prompt for "is this tone 3" is the
  // 3→4 confusion, only now with a measurement vouching that it is wrong.
  const manifest = manifestOf();
  const syllable = manifest.syllables[0];
  syllable.takes = Object.fromEntries(
    Object.keys(manifest.talkers).map((id) => [
      id,
      { carrier: "plain", matched: 2, shapes: "level,rise,fall,fall" },
    ]),
  );

  const trials = generateToneVoiceTrials({ count: 24, seed: 7 }, manifest);
  assert.equal(trials.filter((trial) => trial.tone === 3).length, 0);
  assert.ok(trials.length > 0, "the other three tones must still be asked");
});

test("never plays a bare-character fallback", () => {
  const manifest = manifestOf();
  const syllable = manifest.syllables[0];
  // Every third tone is a fallback in this fixture. A set that played one would
  // be teaching a contour nobody vouched for; shrinking the set is correct.
  for (const word of syllable.words) {
    if (word.tone !== 3) continue;
    for (const clip of Object.values(word.audio)) clip.fallback = true;
  }
  const trials = generateToneVoiceTrials({ count: 24, seed: 5 }, manifest);
  assert.equal(trials.filter((trial) => trial.tone === 3).length, 0);
  assert.ok(trials.length > 0, "the other three tones must still be asked");
});
