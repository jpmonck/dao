import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { evaluateUtterance, type AcceptableExchange } from "./evaluate";

/**
 * The recogniser is the only listener this app has, so the tests are about the
 * boundary: an accepted answer passes, a different sentence does not, and an
 * empty transcript is never turned into a language verdict.
 */

const YES_NO: AcceptableExchange = {
  expectedHanzi: "是，我是学生。你好！",
  expectedPinyin: "shì，wǒ shì xué sheng。nǐ hǎo！",
  accepts: ["是我是学生"],
  yesNo: true,
  acceptPrefix: null,
};

describe("loop evaluation", () => {
  it("accepts the authored answer", () => {
    const check = evaluateUtterance(YES_NO, "是，我是学生。你好！");
    assert.equal(check.verdict, "understood");
    assert.equal(check.intelligibility, 1);
    assert.equal(check.failedCharacters.length, 0);
  });

  it("accepts a prefix that is already a complete reply", () => {
    const check = evaluateUtterance(YES_NO, "是我是学生");
    assert.equal(check.verdict, "understood");
    assert.equal(check.matchedBy, "accept");
    assert.equal(check.target, "是我是学生");
  });

  it("accepts a bare 是 or 不是 to a yes/no prompt", () => {
    const yes = evaluateUtterance(YES_NO, "是");
    assert.equal(yes.verdict, "understood");
    assert.equal(yes.matchedBy, "yes-no");
    assert.equal(yes.intelligibility, 1);

    const no = evaluateUtterance(YES_NO, "不是");
    assert.equal(no.verdict, "understood");
    assert.equal(no.matchedBy, "yes-no");
  });

  it("rejects a different sentence", () => {
    const check = evaluateUtterance(YES_NO, "今天天气很好");
    assert.equal(check.verdict, "unclear");
    assert.ok(check.intelligibility < 0.5);
    assert.ok(check.failedCharacters.length > 0);
  });

  it("reports an empty transcript as empty, not as a wrong answer", () => {
    const check = evaluateUtterance(YES_NO, "   ");
    assert.equal(check.verdict, "empty");
    assert.equal(check.intelligibility, 0);
    assert.equal(check.transcript, "");
    assert.equal(check.matchedBy, "none");
    assert.deepEqual(check.failedCharacters, []);
  });

  it("does not crash on recogniser noise", () => {
    const check = evaluateUtterance(YES_NO, "qwerty asdf");
    assert.equal(check.verdict, "unclear");
    assert.equal(check.intelligibility, 0);
  });

  it("grades typed pinyin as rehearsal and accepts a toneless answer", () => {
    const check = evaluateUtterance(YES_NO, "wo shi xue sheng");
    assert.equal(check.verdict, "understood");
    assert.equal(check.matchedBy, "pinyin");
  });

  it("marks a typed wrong tone as partial, not understood", () => {
    const check = evaluateUtterance(YES_NO, "shi3 wo3 shi4 xue2 sheng1");
    assert.equal(check.verdict, "partial");
    assert.equal(check.matchedBy, "pinyin");
    assert.ok(check.failedTones.includes(4), `expected tone 4 in ${check.failedTones}`);
  });

  it("accepts any name after 我叫", () => {
    const named: AcceptableExchange = {
      expectedHanzi: "我叫小明。",
      expectedPinyin: "wǒ jiào xiǎo míng。",
      accepts: [],
      yesNo: false,
      acceptPrefix: "我叫",
    };
    const check = evaluateUtterance(named, "我叫大卫");
    assert.equal(check.verdict, "understood");
    assert.equal(check.matchedBy, "name");
    assert.equal(check.intelligibility, 1);
  });

  it("never reports more than 100% intelligibility", () => {
    const check = evaluateUtterance(YES_NO, "是，我是学生。你好！是，我是学生。你好！");
    assert.ok(check.intelligibility <= 1);
  });
});
