import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  FIRST_TONE_PAIRS,
  buildFirstToneTrials,
  clipAt,
  gradeFirstTone,
  teachingOrder,
  toneInstruction,
  type FirstTone,
  type FirstToneWord,
} from "./first-tones";

const TONES: FirstTone[] = [1, 2, 3, 4];

function demoWords(): FirstToneWord[] {
  return TONES.map((tone) => ({
    tone,
    hanzi: ["妈", "麻", "马", "骂"][tone - 1],
    pinyin: ["mā", "má", "mǎ", "mà"][tone - 1],
    gloss: ["mother", "hemp; numb", "horse", "to scold"][tone - 1],
    clips: ["xiaoxiao", "yunxi", "yunjian"].map((talker) => ({
      file: `/audio/tone-voices/${talker}-${tone}.mp3`,
      talker,
      talkerLabel: talker,
    })),
  }));
}

describe("the first tone lesson", () => {
  it("offers every tone in a four-option trial", () => {
    const trials = buildFirstToneTrials({
      words: demoWords(),
      count: 6,
      options: 4,
      seed: 7,
    });
    assert.equal(trials.length, 6);
    for (const trial of trials) {
      assert.deepEqual(trial.options, [1, 2, 3, 4]);
      assert.ok(trial.options.includes(trial.tone));
    }
  });

  it("covers all four tones before repeating one", () => {
    const trials = buildFirstToneTrials({
      words: demoWords(),
      count: 4,
      options: 4,
      seed: 11,
    });
    assert.deepEqual(
      trials.map((trial) => trial.tone).sort(),
      [1, 2, 3, 4],
    );
  });

  it("uses the short contrasts first, so the discrimination is the work", () => {
    const trials = buildFirstToneTrials({
      words: demoWords(),
      count: FIRST_TONE_PAIRS.length,
      options: 2,
      seed: 3,
    });
    assert.equal(trials.length, FIRST_TONE_PAIRS.length);
    trials.forEach((trial, index) => {
      const pair = FIRST_TONE_PAIRS[index];
      assert.deepEqual(trial.options, [...pair].sort((a, b) => a - b));
      assert.ok(trial.options.includes(trial.tone));
    });
  });

  it("rotates talkers instead of teaching one voice", () => {
    const trials = buildFirstToneTrials({
      words: demoWords(),
      count: 6,
      options: 4,
      seed: 0,
    });
    const talkers = new Set(trials.map((trial) => trial.talker));
    assert.ok(talkers.size >= 2, `expected more than one talker, got ${[...talkers]}`);
  });

  it("is deterministic for the same seed and different across seeds", () => {
    const a = buildFirstToneTrials({ words: demoWords(), count: 4, options: 4, seed: 5 });
    const b = buildFirstToneTrials({ words: demoWords(), count: 4, options: 4, seed: 5 });
    const c = buildFirstToneTrials({ words: demoWords(), count: 4, options: 4, seed: 6 });
    assert.deepEqual(a, b);
    assert.notDeepEqual(
      a.map((trial) => trial.tone),
      c.map((trial) => trial.tone),
    );
  });

  it("only grades the heard tone as correct", () => {
    const [trial] = buildFirstToneTrials({
      words: demoWords(),
      count: 1,
      options: 4,
      seed: 1,
    });
    assert.equal(gradeFirstTone(trial, trial.tone), true);
    const wrong = trial.options.find((tone) => tone !== trial.tone)!;
    assert.equal(gradeFirstTone(trial, wrong), false);
  });

  it("teaches in ascending tone order, one instruction each", () => {
    const ordered = teachingOrder(demoWords());
    assert.deepEqual(
      ordered.map((word) => word.tone),
      [1, 2, 3, 4],
    );
    for (const tone of TONES) {
      const instruction = toneInstruction(tone);
      assert.ok(instruction.length > 20, `tone ${tone} needs a usable instruction`);
      assert.notEqual(instruction, toneInstruction(tone === 4 ? 3 : ((tone + 1) as FirstTone)));
    }
  });

  it("cycles clips so a second listen is another talker", () => {
    const [word] = demoWords();
    const first = clipAt(word, 0)!;
    const second = clipAt(word, 1)!;
    assert.notEqual(first.talker, second.talker);
    assert.equal(clipAt(word, 3)!.talker, first.talker);
    assert.equal(clipAt(undefined, 0), null);
  });

  it("survives a thin corpus instead of inventing trials", () => {
    const only = demoWords().slice(0, 1);
    const trials = buildFirstToneTrials({ words: only, count: 6, options: 4, seed: 2 });
    assert.ok(trials.every((trial) => trial.tone === 1));
    assert.deepEqual(buildFirstToneTrials({ words: [], count: 6, options: 4, seed: 2 }), []);
  });
});
