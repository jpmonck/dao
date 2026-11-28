import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  gradeDecomposition,
  gradeReading,
  gradeRecognition,
  parseReading,
} from "@/lib/drills/script-grade";

describe("reading input", () => {
  it("accepts the two notations a learner might type", () => {
    assert.deepEqual(parseReading("ma3"), { plain: "ma", tone: 3 });
    assert.deepEqual(parseReading("mǎ"), { plain: "ma", tone: 3 });
    assert.deepEqual(parseReading("MA3"), { plain: "ma", tone: 3 });
    assert.deepEqual(parseReading("  ma3  "), { plain: "ma", tone: 3 });
  });

  it("treats a missing tone as the neutral tone, not as an unmarked answer", () => {
    assert.deepEqual(parseReading("ma"), { plain: "ma", tone: 0 });
    assert.deepEqual(parseReading("ma5"), { plain: "ma", tone: 0 });
    assert.deepEqual(parseReading("de"), { plain: "de", tone: 0 });
  });

  it("folds ü, v and u: to the same letter", () => {
    const expected = { plain: "lv", tone: 4 };
    assert.deepEqual(parseReading("lǜ"), expected);
    assert.deepEqual(parseReading("lv4"), expected);
    assert.deepEqual(parseReading("lü4"), expected);
    assert.deepEqual(parseReading("lu:4"), expected);
  });

  it("has nothing to grade when nothing was typed", () => {
    assert.equal(parseReading(""), null);
    assert.equal(parseReading("   "), null);
    assert.equal(parseReading("-"), null);
  });
});

describe("reading verdicts", () => {
  it("accepts a correct reading", () => {
    assert.equal(gradeReading(["mǎ"], "ma3").verdict, "right");
    assert.equal(gradeReading(["mǎ"], "mǎ").verdict, "right");
  });

  it("separates a wrong tone from a wrong syllable", () => {
    // The same letters with the wrong tone is a tone problem: the character was
    // recognised. A different syllable is a different failure entirely.
    assert.equal(gradeReading(["mǎ"], "ma").verdict, "tone");
    assert.equal(gradeReading(["mǎ"], "ma1").verdict, "tone");
    assert.equal(gradeReading(["mǎ"], "ma4").verdict, "tone");
    assert.equal(gradeReading(["mǎ"], "mi2").verdict, "syllable");
  });

  it("accepts every reading the syllabus attests", () => {
    // 了 is le in 为了 and liǎo in 了解. A test that accepts one of those is
    // testing the dictionary, not the learner.
    const accepted = ["liǎo", "le"];
    assert.equal(gradeReading(accepted, "le").verdict, "right");
    assert.equal(gradeReading(accepted, "liao3").verdict, "right");
    // A reduced variant is a real answer, so it is not a failure either.
    assert.equal(gradeReading(accepted, "liao").verdict, "tone");
  });

  it("does not treat a missing reading as correct", () => {
    assert.equal(gradeReading(["mǎ"], "").verdict, "empty");
    assert.equal(gradeReading([], "ma3").verdict, "syllable");
  });
});

describe("recognition needs both halves", () => {
  const prompt = {
    hanzi: "是",
    readings: ["shì"],
    glossOptions: ["to be", "fruit", "hand", "public"],
    glossIndex: 0,
  };

  it("passes only when the reading and the sense are both right", () => {
    const good = gradeRecognition(prompt, "shi4", 0);
    assert.equal(good.correct, true);
    assert.equal(good.glossRight, true);

    const wrongSense = gradeRecognition(prompt, "shi4", 2);
    assert.equal(wrongSense.correct, false);
    assert.equal(wrongSense.reading.verdict, "right");

    const wrongTone = gradeRecognition(prompt, "shi2", 0);
    assert.equal(wrongTone.correct, false);
    assert.equal(wrongTone.reading.verdict, "tone");
  });

  it("fails when no sense was chosen, even with a perfect reading", () => {
    assert.equal(gradeRecognition(prompt, "shi4", null).correct, false);
  });
});

describe("decomposition", () => {
  it("counts the meaning part, not the sound part", () => {
    const prompt = {
      hanzi: "像",
      meaning: { index: 1 },
      sound: { index: 0 },
    };
    const both = gradeDecomposition(prompt, 1, 0);
    assert.equal(both.correct, true);
    assert.equal(both.meaningRight, true);
    assert.equal(both.soundRight, true);

    // Naming the sound and missing the meaning does not pass: the milestone is
    // "name the semantic radical".
    const soundOnly = gradeDecomposition(prompt, 3, 0);
    assert.equal(soundOnly.correct, false);
    assert.equal(soundOnly.soundRight, true);
  });

  it("reports no sound question when the data has no predictive cue", () => {
    const result = gradeDecomposition({ hanzi: "被", meaning: { index: 0 }, sound: null }, 0, null);
    assert.equal(result.soundRight, null);
    assert.equal(result.correct, true);
  });

  it("does not treat an unanswered question as correct", () => {
    const result = gradeDecomposition({ hanzi: "像", meaning: { index: 1 }, sound: { index: 0 } }, null, 0);
    assert.equal(result.meaningRight, false);
    assert.equal(result.correct, false);
  });
});
