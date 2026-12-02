import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { LoopCheck } from "./evaluate";
import { scriptedTurn } from "./reply";
import type { LoopVerdict, SpeakingExchange } from "./types";

const EXCHANGE: SpeakingExchange = {
  id: "hsk1-u001#0",
  unitId: "hsk1-u001",
  sceneTitle: "Two new students",
  sceneSetting: "You meet another student before class.",
  promptHanzi: "你好！",
  promptPinyin: "nǐ hǎo！",
  promptEn: "Hello!",
  promptAudio: "/audio/dialogue/prompt.mp3",
  expectedHanzi: "你好！",
  expectedPinyin: "nǐ hǎo！",
  expectedEn: "Hello!",
  expectedAudio: "/audio/dialogue/expected.mp3",
  accepts: [],
  yesNo: false,
  acceptPrefix: null,
  followUpHanzi: "再见！",
  followUpPinyin: "zài jiàn！",
  followUpEn: "Goodbye!",
  followUpAudio: "/audio/dialogue/follow.mp3",
  position: 1,
};

function check(verdict: LoopVerdict): LoopCheck {
  return {
    verdict,
    transcript: verdict === "empty" ? "" : "你好",
    target: "你好！",
    alignment: {
      score: 0,
      correct: 0,
      total: 0,
      cells: [],
      mistakes: [],
      homophones: [],
      exact: false,
    },
    diagnostic: {
    score: 1,
    correct: 5,
    total: 5,
    cells: [],
    mistakes: [],
    homophones: [],
    exact: false,
  },
  intelligibility: verdict === "understood" ? 1 : 0,
    matchedBy: "none",
    failedCharacters: [],
    failedTones: [],
  };
}

describe("scripted branches", () => {
  it("continues with the authored next line when understood", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("understood"),
      attempt: 1,
      index: 0,
      total: 4,
    });
    assert.equal(turn.branch, "advance");
    assert.equal(turn.hanzi, "再见！");
    assert.equal(turn.pinyin, "zài jiàn！");
    assert.equal(turn.audio, "/audio/dialogue/follow.mp3");
    assert.equal(turn.next, 1);
    assert.equal(turn.showModel, false);
  });

  it("closes the scene after the last understood exchange", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("understood"),
      attempt: 1,
      index: 3,
      total: 4,
    });
    assert.equal(turn.branch, "close");
    assert.equal(turn.hanzi, null);
    assert.equal(turn.next, null);
  });

  it("repeats the prompt and reveals the target after a partial first attempt", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("partial"),
      attempt: 1,
      index: 0,
      total: 4,
    });
    assert.equal(turn.branch, "repair");
    assert.equal(turn.hanzi, EXCHANGE.promptHanzi);
    assert.equal(turn.audio, EXCHANGE.promptAudio);
    assert.equal(turn.next, 0);
    assert.equal(turn.showModel, true);
    assert.match(turn.en, /Not quite understood/);
  });

  it("blames the microphone, not the learner, when nothing was heard", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("empty"),
      attempt: 1,
      index: 0,
      total: 4,
    });
    assert.equal(turn.branch, "repair");
    assert.match(turn.en, /Nothing reached the recogniser/);
    assert.match(turn.en, /microphone|type the answer/i);
  });

  it("moves on after a second miss and keeps the line as a repair", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("partial"),
      attempt: 2,
      index: 0,
      total: 4,
    });
    assert.equal(turn.branch, "move-on");
    assert.equal(turn.hanzi, "再见！");
    assert.equal(turn.next, 1);
    assert.equal(turn.showModel, true);
    assert.match(turn.en, /come back to that line/);
  });

  it("closes rather than moving past the last exchange", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("unclear"),
      attempt: 2,
      index: 3,
      total: 4,
    });
    assert.equal(turn.branch, "close");
    assert.equal(turn.next, null);
    assert.match(turn.en, /last exchange/);
    assert.equal(turn.showModel, true);
  });

  it("still advances when the answer lands on the retry", () => {
    const turn = scriptedTurn({
      exchange: EXCHANGE,
      check: check("understood"),
      attempt: 2,
      index: 1,
      total: 4,
    });
    assert.equal(turn.branch, "advance");
    assert.equal(turn.next, 2);
  });
});
