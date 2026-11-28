import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  EXTENSIVE_COVERAGE,
  USABLE_COVERAGE,
  classifyCoverage,
  coverageOf,
  measureCoverage,
  vocabularyThroughBand,
} from "@/lib/reading/coverage";
import { buildLexicon, contentTokens, isChinese, segment } from "@/lib/reading/segment";

const lexicon = buildLexicon(["学生", "学习", "学", "生", "医生", "你好", "你", "好", "的", "我", "是"]);

function texts(input: string): string[] {
  return segment(input, lexicon)
    .filter((token) => token.kind !== "other")
    .map((token) => token.text);
}

describe("segmentation", () => {
  it("prefers the longest word the lexicon has", () => {
    assert.deepEqual(texts("学生学习"), ["学生", "学习"]);
    assert.deepEqual(texts("医生好"), ["医生", "好"]);
  });

  it("falls back to single characters rather than inventing words", () => {
    assert.deepEqual(texts("猫学生学习"), ["猫", "学生", "学习"]);
  });

  it("keeps punctuation and Latin out of the measurement", () => {
    const tokens = segment("你好！我是学生。OK", lexicon);
    assert.deepEqual(
      tokens.map((token) => token.text),
      ["你好", "！", "我", "是", "学生", "。OK"],
    );
    assert.deepEqual(
      contentTokens(tokens).map((token) => token.text),
      ["你好", "我", "是", "学生"],
    );
  });

  it("records offsets that slice the original text", () => {
    const input = "你好，学生！";
    for (const token of segment(input, lexicon)) {
      assert.equal(input.slice(token.start, token.end), token.text);
    }
  });

  it("handles text with no Chinese at all", () => {
    const tokens = segment("123 abc!", lexicon);
    assert.equal(contentTokens(tokens).length, 0);
  });

  it("knows what counts as Chinese", () => {
    assert.equal(isChinese("学生"), true);
    assert.equal(isChinese("学生a"), false);
    assert.equal(isChinese(""), false);
  });
});

const known = vocabularyThroughBand(
    [
      { hanzi: "学生", band: 1 },
      { hanzi: "学习", band: 1 },
      { hanzi: "我", band: 1 },
      { hanzi: "是", band: 1 },
    ],
    1,
);

describe("coverage", () => {
  it("counts words, not characters", () => {
    // 学生 is known and counts once, though it is two characters.
    const coverage = coverageOf("我是学生", lexicon, known);
    assert.equal(coverage.total, 3);
    assert.equal(coverage.known, 3);
    assert.equal(coverage.ratio, 1);
  });

  it("does not credit a two-character word from its parts", () => {
    const onlyParts = vocabularyThroughBand(
      [
        { hanzi: "学", band: 1 },
        { hanzi: "生", band: 1 },
      ],
      1,
    );
    // 学生 segments as one word and is not in this vocabulary…
    const coverage = coverageOf("学生", lexicon, onlyParts);
    assert.equal(coverage.total, 1);
    assert.equal(coverage.known, 0);
    assert.equal(coverage.ratio, 0);
  });

  it("credits a single-character word the vocabulary contains", () => {
    const parts = vocabularyThroughBand([{ hanzi: "学", band: 1 }], 1);
    // 学学生 splits as 学 + 学生; the learner has met 学 as a word.
    const coverage = coverageOf("学学生", lexicon, parts);
    assert.equal(coverage.total, 2);
    assert.equal(coverage.known, 1);
    assert.equal(coverage.ratio, 0.5);
  });

  it("credits characters that are outside the word lexicon", () => {
    const parts = vocabularyThroughBand([{ hanzi: "猫", band: 1 }], 1);
    const coverage = coverageOf("猫是学生", lexicon, parts);
    // 猫 is not a word in this lexicon, so it is a character token and is known.
    assert.equal(coverage.total, 3);
    assert.equal(coverage.known, 1);
  });

  it("lists what is unknown, most frequent first", () => {
    const coverage = coverageOf("我是医生。医生好。", lexicon, known);
    assert.deepEqual(
      coverage.unknown.map((entry) => entry.text),
      ["医生", "好"],
    );
    assert.equal(coverage.unknown[0]!.count, 2);
  });

  it("treats an empty text as zero coverage, not a division by zero", () => {
    const coverage = coverageOf("。！", lexicon, known);
    assert.equal(coverage.total, 0);
    assert.equal(coverage.ratio, 0);
    assert.equal(coverage.fit, "study");
  });

  it("bands the ratio at the documented thresholds", () => {
    assert.equal(classifyCoverage(1), "extensive");
    assert.equal(classifyCoverage(EXTENSIVE_COVERAGE), "extensive");
    assert.equal(classifyCoverage(0.97), "usable");
    assert.equal(classifyCoverage(USABLE_COVERAGE), "usable");
    assert.equal(classifyCoverage(0.94), "study");
  });

  it("builds a known set from a band and its characters", () => {
    const vocabulary = vocabularyThroughBand(
      [
        { hanzi: "学生", band: 1 },
        { hanzi: "经济", band: 4 },
      ],
      2,
    );
    assert.equal(vocabulary.words.has("学生"), true);
    assert.equal(vocabulary.words.has("经济"), false);
    assert.equal(vocabulary.characters.has("学"), true);
    assert.equal(vocabulary.characters.has("经"), false);
  });
});

describe("measurement of a composed text", () => {
  it("matches the fraction a reader would see", () => {
    const vocabulary = vocabularyThroughBand(
      [
        { hanzi: "我", band: 1 },
        { hanzi: "是", band: 1 },
      ],
      1,
    );
    const coverage = coverageOf("我是医生学生", lexicon, vocabulary);
    assert.equal(coverage.total, 4);
    assert.equal(coverage.known, 2);
    assert.equal(coverage.ratio, 0.5);
    assert.equal(coverage.fit, "study");
    assert.deepEqual(
      coverage.unknown.map((entry) => entry.text).sort(),
      ["学生", "医生"].sort(),
    );
  });

  it("is stable across repeated calls", () => {
    const first = measureCoverage(segment("我是学生", lexicon), known);
    const second = measureCoverage(segment("我是学生", lexicon), known);
    assert.deepEqual(first, second);
  });
});
