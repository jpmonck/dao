/**
 * Tests for the tone minimal-pair drill data.
 *
 * Run with:
 *   npx tsx --test lib/drills/minimal-pairs.test.ts
 *
 * The point of these tests is reproducibility and legality of the generated
 * trials, not pedagogy. They read the real generated corpus, so they also
 * catch a corpus that has stopped producing minimal pairs.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { plainPinyin, splitSyllables, toneSequence } from "../content/pinyin";
import {
  buildMinimalPairIndex,
  describeConfusion,
  describeSequenceMiss,
  getMinimalPairStats,
  mulberry32,
  pickContrastPairs,
  pickTrials,
  scoreAnswer,
  type TonePairItem,
  type TonePairTrial,
} from "./minimal-pairs";

function plainSyllables(pinyin: string): number {
  return splitSyllables(pinyin).length;
}

function item(
  hanzi: string,
  pinyin: string,
  band: number,
  gloss = "",
): TonePairItem {
  const plain = plainPinyin(pinyin);
  const syllables = plainSyllables(pinyin);
  return {
    hanzi,
    pinyin,
    plain,
    key: syllables <= 1 ? plain : `${plain}|${syllables}`,
    tones: toneSequence(pinyin),
    band,
    gloss,
  };
}

/** Compare trials without the seed-bearing id. */
function fingerprint(trials: TonePairTrial[]): string {
  return trials
    .map(
      (trial) =>
        `${trial.prompt.hanzi}|${trial.prompt.pinyin}|${trial.options
          .map((option) => `${option.hanzi}:${option.pinyin}`)
          .join(",")}|${trial.correctIndex}`,
    )
    .join("\n");
}

test("buildMinimalPairIndex is non-empty and every bucket is a real tone contrast", () => {
  const index = buildMinimalPairIndex();

  assert.ok(index.size > 0, "the real corpus must produce at least one bucket");

  for (const [key, bucket] of index) {
    assert.ok(bucket.length >= 2, `${key} must have at least two options`);

    const syllables = bucket[0].tones.length;
    assert.ok(syllables === 1 || syllables === 2, `${key} has an unsupported length`);

    for (const entry of bucket) {
      assert.equal(entry.key, key, `${entry.hanzi} must use the bucket key`);
      assert.equal(
        entry.plain,
        key.split("|")[0],
        `${entry.hanzi} plain pinyin must match the bucket`,
      );
      assert.equal(
        plainPinyin(entry.pinyin),
        entry.plain,
        `${entry.hanzi} pinyin must strip to ${entry.plain}`,
      );
      assert.equal(entry.tones.length, syllables, `${key} mixes syllable counts`);
      assert.ok(
        entry.tones.every((tone) => tone >= 1 && tone <= 4),
        `${entry.hanzi} must be a full tone 1-4 in every syllable`,
      );
    }

    const toneSignatures = bucket.map((entry) => entry.tones.join("-"));
    assert.equal(
      new Set(toneSignatures).size,
      toneSignatures.length,
      `${key} must hold at most one entry per tone pattern`,
    );
    assert.ok(
      new Set(toneSignatures).size >= 2,
      `${key} must actually contrast tones`,
    );
  }
});

test("two-syllable items are labelled with surface tones, not dictionary tones", () => {
  const index = buildMinimalPairIndex();

  const items = [...index.values()].flat().filter((entry) => entry.tones.length === 2);
  assert.ok(items.length >= 100, "the corpus should supply real two-syllable contrasts");

  for (const entry of items) {
    // A dictionary 3-3 is spoken 2-3; the drill must label what the learner
    // hears or every answer is unfair.
    const dictionary = toneSequence(entry.pinyin);
    if (dictionary[0] === 3 && dictionary[1] === 3) {
      assert.deepEqual(entry.tones, [2, 3], `${entry.hanzi} kept lexical 3-3`);
    } else {
      assert.deepEqual(entry.tones, dictionary, `${entry.hanzi} changed without sandhi`);
    }
  }

  const keyed = index.get("keyi|2");
  if (keyed) {
    const keyi = keyed.find((entry) => entry.hanzi === "可以");
    if (keyi) assert.deepEqual(keyi.tones, [2, 3], "可以 is spoken 2-3");
  }
});

test("pickTrials can be restricted to one or two syllable contrasts", () => {
  const index = buildMinimalPairIndex();

  const single = pickTrials({ index, count: 10, seed: 5, syllables: 1 });
  const double = pickTrials({ index, count: 10, seed: 5, syllables: 2 });

  assert.ok(single.length > 0);
  assert.ok(double.length > 0);
  for (const trial of single) {
    assert.equal(trial.prompt.tones.length, 1);
    assert.ok(trial.options.every((option) => option.tones.length === 1));
  }
  for (const trial of double) {
    assert.equal(trial.prompt.tones.length, 2);
    assert.ok(trial.options.every((option) => option.tones.length === 2));
  }
});

test("pickTrials is deterministic for one seed and changes with another", () => {
  const index = buildMinimalPairIndex();

  const first = pickTrials({ index, count: 8, seed: 42 });
  const again = pickTrials({ index, count: 8, seed: 42 });
  const other = pickTrials({ index, count: 8, seed: 43 });

  assert.equal(first.length, 8);
  assert.deepEqual(fingerprint(first), fingerprint(again));
  assert.notDeepEqual(fingerprint(first), fingerprint(other));
});

test("every trial is answerable: shared plain pinyin, one correct option, no duplicates", () => {
  const index = buildMinimalPairIndex();
  const trials = pickTrials({ index, count: 12, seed: 7 });

  assert.ok(trials.length > 0);

  for (const trial of trials) {
    const promptPlain = plainPinyin(trial.prompt.pinyin);
    assert.equal(trial.contrast, "same-syllable");
    assert.ok(trial.options.length >= 2 && trial.options.length <= 4);
    assert.ok(trial.correctIndex >= 0 && trial.correctIndex < trial.options.length);

    for (const option of trial.options) {
      assert.equal(option.plain, promptPlain);
    }

    const exactPromptMatches = trial.options.filter(
      (option) =>
        option.hanzi === trial.prompt.hanzi &&
        option.tones.join("-") === trial.prompt.tones.join("-"),
    );
    assert.equal(exactPromptMatches.length, 1);

    assert.equal(
      trial.options[trial.correctIndex].hanzi,
      trial.prompt.hanzi,
      "the correct index must point at the prompt",
    );

    const hanzi = trial.options.map((option) => option.hanzi);
    assert.equal(new Set(hanzi).size, hanzi.length, "options must not repeat");

    const tones = trial.options.map((option) => option.tones.join("-"));
    assert.equal(new Set(tones).size, tones.length, "options must differ in tone");

    const scored = scoreAnswer(trial, trial.correctIndex);
    assert.equal(scored.correct, true);
    assert.equal(scored.expected?.hanzi, trial.prompt.hanzi);
    assert.equal(scored.chosen?.hanzi, trial.prompt.hanzi);
  }
});

test("scoreAnswer rejects out-of-range and non-integer indices without throwing", () => {
  const index = buildMinimalPairIndex();
  const [trial] = pickTrials({ index, count: 1, seed: 3 });
  assert.ok(trial);

  const badIndices = [-1, trial.options.length, 99, Number.NaN, Infinity, 1.5];
  for (const bad of badIndices) {
    const result = scoreAnswer(trial, bad);
    assert.equal(result.correct, false, `index ${bad} must not be correct`);
    assert.equal(result.chosen, null, `index ${bad} must not resolve to an option`);
    assert.equal(result.expected?.hanzi, trial.prompt.hanzi);
  }

  const wrongIndex = (trial.correctIndex + 1) % trial.options.length;
  const wrong = scoreAnswer(trial, wrongIndex);
  assert.equal(wrong.correct, false);
  assert.equal(wrong.chosen?.hanzi, trial.options[wrongIndex].hanzi);
});

test("trial count is respected but never padded with duplicate prompts", () => {
  const fourToneBucket = buildMinimalPairIndex([
    item("妈", "mā", 1, "mother"),
    item("麻", "má", 1, "hemp"),
    item("马", "mǎ", 1, "horse"),
    item("骂", "mà", 1, "to scold"),
  ]);

  assert.equal(fourToneBucket.size, 1);
  assert.equal(fourToneBucket.get("ma")?.length, 4);

  const trials = pickTrials({
    index: fourToneBucket,
    count: 10,
    bands: [1],
    seed: 11,
  });

  assert.equal(trials.length, 4, "one unique prompt per tone, no padding");
  assert.equal(
    new Set(trials.map((trial) => trial.prompt.hanzi)).size,
    trials.length,
  );
  for (const trial of trials) {
    assert.equal(trial.options.length, 4);
  }
});

test("a bucket with fewer than two distinct tones cannot form a trial", () => {
  const degenerate = buildMinimalPairIndex([
    item("妈", "mā", 1, "mother"),
    item("抹", "mā", 1, "to wipe"),
  ]);

  assert.equal(degenerate.size, 0);
  assert.deepEqual(
    pickTrials({ index: degenerate, count: 5, seed: 1 }),
    [],
  );
  assert.deepEqual(
    pickTrials({ index: new Map(), count: 5, seed: 1 }),
    [],
  );
});

test("requireAllFourTones only emits four-option trials covering tones 1-4", () => {
  const index = buildMinimalPairIndex();
  const trials = pickTrials({
    index,
    count: 5,
    seed: 5,
    requireAllFourTones: true,
  });

  assert.ok(trials.length > 0, "the corpus has four-tone buckets");
  for (const trial of trials) {
    assert.equal(trial.options.length, 4);
    assert.deepEqual(
      [...new Set(trial.options.map((option) => option.tones[0]))].sort(),
      [1, 2, 3, 4],
    );
  }
});

test("pickContrastPairs builds deterministic two-option trials with two tones", () => {
  const first = pickContrastPairs(6, 99);
  const again = pickContrastPairs(6, 99);
  const other = pickContrastPairs(6, 100);

  assert.equal(first.length, 6);
  assert.deepEqual(fingerprint(first), fingerprint(again));
  assert.notDeepEqual(fingerprint(first), fingerprint(other));

  for (const trial of first) {
    assert.equal(trial.options.length, 2);
    assert.equal(new Set(trial.options.map((option) => option.plain)).size, 1);
    assert.equal(new Set(trial.options.map((option) => option.tones.join("-"))).size, 2);
  }
});

test("describeConfusion names the common 2-3, 3-4 and 1-4 swaps", () => {
  assert.match(describeConfusion([2, 3]), /second and third/i);
  assert.match(describeConfusion([3, 2]), /second and third/i);
  assert.match(describeConfusion([3, 4]), /third and fourth/i);
  assert.match(describeConfusion([4, 3]), /third and fourth/i);
  assert.match(describeConfusion([1, 4]), /first and fourth/i);
  assert.match(describeConfusion([4, 1]), /first and fourth/i);
  assert.ok(describeConfusion([1, 2]).length > 20);
  assert.ok(describeConfusion([]).length > 20);
});

test("describeSequenceMiss only claims the rest matched when it did", () => {
  const oneSwap = describeSequenceMiss([3, 2], [4, 2]);
  assert.match(oneSwap, /first syllable was third tone, not fourth tone/);
  assert.match(oneSwap, /rest of the pattern matched/);

  const twoSwaps = describeSequenceMiss([3, 2], [4, 1]);
  assert.match(twoSwaps, /first syllable was third tone, not fourth tone/);
  assert.doesNotMatch(twoSwaps, /rest of the pattern matched/);
});

test("mulberry32 is repeatable and stays in [0, 1)", () => {
  const a = mulberry32(123);
  const b = mulberry32(123);
  for (let i = 0; i < 20; i += 1) {
    const value = a();
    assert.equal(value, b());
    assert.ok(value >= 0 && value < 1);
  }
});

test("stats report a non-empty overall bucket count and per-band counts", () => {
  const stats = getMinimalPairStats(buildMinimalPairIndex());

  assert.ok(stats.bucketCount > 0);
  assert.ok(stats.itemCount >= stats.bucketCount * 2);
  for (const band of ["1", "2", "3", "4", "5", "6", "7"]) {
    assert.ok(stats.byBand[band]);
    assert.ok(stats.byBand[band].items >= 0);
  }
  assert.ok(stats.byBand["1"].buckets > 0);
});
