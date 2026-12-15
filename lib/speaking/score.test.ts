import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { scoreLoop, verdictLabel, type SpokenOutcome } from "./score";
import type { LoopVerdict, SpeakingExchange } from "./types";

function exchange(id: string, position: number, expected = "是，我是学生。"): SpeakingExchange {
  return {
    id,
    unitId: "hsk1-u001",
    sceneTitle: "Two new students",
    sceneSetting: "Before class.",
    promptHanzi: "你是学生吗？",
    promptPinyin: "nǐ shì xué sheng ma？",
    promptEn: "Are you a student?",
    promptAudio: "/audio/dialogue/prompt.mp3",
    expectedHanzi: expected,
    expectedPinyin: "shì，wǒ shì xué sheng。",
    expectedEn: "Yes, I'm a student.",
    expectedAudio: "/audio/dialogue/expected.mp3",
    accepts: [],
    yesNo: true,
    acceptPrefix: null,
    followUpHanzi: null,
    followUpPinyin: null,
    followUpEn: null,
    followUpAudio: null,
    position,
  };
}

function outcome(
  entry: SpeakingExchange,
  verdict: LoopVerdict,
  overrides: Partial<SpokenOutcome> = {},
): SpokenOutcome {
  return {
    exchangeId: entry.id,
    unitId: entry.unitId,
    promptHanzi: entry.promptHanzi,
    promptPinyin: entry.promptPinyin,
    expectedHanzi: entry.expectedHanzi,
    expectedPinyin: entry.expectedPinyin,
    expectedEn: entry.expectedEn,
    verdict,
    transcript: verdict === "empty" ? "" : "是我是学生",
    attempt: 1,
    typed: false,
    failedCharacters: [],
    failedTones: [],
    ...overrides,
  };
}

describe("loop scorecard", () => {
  it("counts each verdict once and computes accuracy from the first attempt", () => {
    const one = exchange("a#0", 1);
    const two = exchange("a#1", 2);
    const card = scoreLoop({
      exchanges: [one, two],
      outcomes: [outcome(one, "understood"), outcome(two, "unclear")],
      at: "2026-11-29T10:00:00.000Z",
    });
    assert.equal(card.exchanges, 2);
    assert.equal(card.understood, 1);
    assert.equal(card.unclear, 1);
    assert.equal(card.accuracy, 0.5);
    assert.equal(card.at, "2026-11-29T10:00:00.000Z");
  });

  it("picks the worst line as the single repair", () => {
    const partial = exchange("a#0", 1);
    const unclear = exchange("a#1", 2, "不是，我是老师。");
    const card = scoreLoop({
      exchanges: [partial, unclear],
      outcomes: [
        outcome(partial, "partial", {
          failedCharacters: [{ char: "是", typed: "四", tone: 4 }],
          failedTones: [4],
        }),
        outcome(unclear, "unclear", {
          transcript: "今天天气",
          failedCharacters: [{ char: "老", typed: "天", tone: 3 }],
          failedTones: [3],
        }),
      ],
    });
    assert.ok(card.repair);
    assert.equal(card.repair!.exchangeId, "a#1");
    assert.equal(card.repair!.typed, false, "the scorecard must say the miss was spoken");
    assert.equal(card.repair!.tones[0], 3);
    assert.match(card.repair!.why, /今天天气/);
    assert.match(card.repair!.why, /老/);
  });

  it("leaves no language repair when every line was understood", () => {
    const one = exchange("a#0", 1);
    const two = exchange("a#1", 2);
    const card = scoreLoop({
      exchanges: [one, two],
      outcomes: [outcome(one, "understood"), outcome(two, "understood")],
    });
    assert.equal(card.repair, null);
    assert.equal(card.accuracy, 1);
  });

  it("does not turn a microphone failure into tomorrow's language repair", () => {
    const one = exchange("a#0", 1);
    const card = scoreLoop({
      exchanges: [one],
      outcomes: [outcome(one, "empty")],
    });
    assert.equal(card.repair, null);
    assert.equal(card.empty, 1);
    assert.match(card.headline, /Nothing was recognised/);
  });

  it("says plainly when a run was typed rather than spoken", () => {
    const one = exchange("a#0", 1);
    const card = scoreLoop({
      exchanges: [one],
      outcomes: [outcome(one, "understood", { typed: true })],
    });
    assert.equal(card.spoken, false);
    assert.equal(card.typedCount, 1);
    assert.match(card.detail, /typed/);
    assert.match(card.detail, /none of this run/);
  });

  it("collects the tones of the characters that did not land", () => {
    const one = exchange("a#0", 1);
    const two = exchange("a#1", 2);
    const card = scoreLoop({
      exchanges: [one, two],
      outcomes: [
        outcome(one, "partial", { failedTones: [3] }),
        outcome(two, "unclear", { failedTones: [2, 4] }),
      ],
    });
    assert.deepEqual(card.failedTones, [2, 3, 4]);
    assert.match(card.toneNote!, /tone/);
    assert.match(card.toneNote!, /Speech recognition hears words, not pitch/);
  });

  it("labels every verdict without pretending one is a score", () => {
    assert.equal(verdictLabel("understood"), "Understood");
    assert.equal(verdictLabel("partial"), "Partly understood");
    assert.equal(verdictLabel("unclear"), "Not understood");
    assert.equal(verdictLabel("empty"), "Nothing recognised");
  });
});
