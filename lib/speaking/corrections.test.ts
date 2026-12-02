import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateUtterance } from "./evaluate";
import { MAX_CORRECTIONS, correctionsFor } from "./corrections";
import type { SpeakingExchange } from "./types";

const exchange: SpeakingExchange = {
  id: "hsk1-u001.2",
  unitId: "hsk1-u001",
  sceneTitle: "Two new students",
  sceneSetting: "Before class.",
  promptHanzi: "你是学生吗？",
  promptPinyin: "nǐ shì xué sheng ma？",
  promptEn: "Are you a student?",
  promptAudio: null,
  expectedHanzi: "是，我是学生。",
  expectedPinyin: "shì，wǒ shì xué sheng。",
  expectedEn: "Yes, I am a student.",
  expectedAudio: null,
  accepts: ["我是学生", "是"],
  yesNo: true,
  acceptPrefix: null,
  followUpHanzi: null,
  followUpPinyin: null,
  followUpEn: null,
  followUpAudio: null,
  position: 1,
};

describe("per-turn corrections", () => {
  it("says nothing when the answer was understood", () => {
    const check = evaluateUtterance(exchange, "是，我是学生。");
    assert.equal(check.verdict, "understood");
    const result = correctionsFor(check);
    assert.deepEqual(result.items, []);
    assert.equal(result.withheld, "understood");
  });

  it("says nothing when the microphone produced nothing", () => {
    const check = evaluateUtterance(exchange, "");
    assert.equal(check.verdict, "empty");
    const result = correctionsFor(check);
    assert.deepEqual(result.items, []);
    assert.equal(result.withheld, "nothing-heard");
  });

  it("names the substituted character and what the recogniser heard", () => {
    // 「四」 for 「是」: a substitution inside an otherwise workable answer. The
    // accepted prefix 「我是学生」 counts, so the diagnostic aligner is the only
    // thing that knows the first 是 was missing too.
    const check = evaluateUtterance(exchange, "我四学");
    const result = correctionsFor(check);
    const wrong = result.items.find((item) => item.heard !== null);
    assert.ok(wrong, "a substitution should be named");
    assert.equal(wrong!.hanzi, "是");
    assert.equal(wrong!.heard, "四");
    assert.equal(wrong!.tone, 4);
    assert.match(wrong!.note, /heard/);
  });

  it("says nothing when the answer was a different sentence", () => {
    const check = evaluateUtterance(exchange, "他老师好");
    assert.equal(check.verdict, "unclear");
    const result = correctionsFor(check);
    assert.deepEqual(result.items, []);
    assert.equal(result.withheld, "different-answer");
  });

  it("never shows more than two, and counts the rest", () => {
    // A long line with several near-misses rather than a different sentence.
    const long: SpeakingExchange = {
      ...exchange,
      expectedHanzi: "我家有六口人。",
      expectedPinyin: "wǒ jiā yǒu liù kǒu rén。",
      accepts: [],
      yesNo: false,
    };
    const check = evaluateUtterance(long, "我家有。");
    const result = correctionsFor(check);
    assert.ok(result.items.length <= MAX_CORRECTIONS);
    assert.equal(result.items.length + result.more, check.failedCharacters.filter((entry) => entry.char).length);
    assert.ok(result.more > 0, "this answer should have more misses than the cap");
  });

  it("numbers the corrections against the authored line, not the prefix that passed", () => {
    // 「是」 is both the dropped first character and a valid one-character
    // answer, so the verdict alignment stops at it; the position has to come
    // from the full-line diagnosis or the first correction would point at a
    // character that landed.
    const check = evaluateUtterance(exchange, "我学生");
    const content = [...exchange.expectedHanzi].filter((char) => /[\u3400-\u9fff]/.test(char));
    const items = correctionsFor(check).items;
    assert.ok(items.length >= 2);
    for (const item of items) {
      assert.equal(content[item.position - 1], item.hanzi);
    }
    assert.ok(items[0]!.position < items[1]!.position, "corrections come in line order");
  });

  it("honours a caller's smaller cap", () => {
    const check = evaluateUtterance(exchange, "我学生");
    const result = correctionsFor(check, 1);
    assert.equal(result.items.length, 1);
  });

  it("carries a tone only when the expected pinyin parsed one", () => {
    const check = evaluateUtterance(exchange, "我学生");
    for (const item of correctionsFor(check).items) {
      assert.ok(item.tone === null || (item.tone >= 1 && item.tone <= 5));
    }
  });
});
