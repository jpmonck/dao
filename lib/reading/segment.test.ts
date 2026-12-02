import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getWords } from "@/lib/content/load";
import { buildLexicon, contentTokens, nameTokens, segment } from "@/lib/reading/segment";

/**
 * Segmentation, locked down.
 *
 * Every coverage number the app shows is downstream of this split, so the cases
 * that used to be wrong are pinned here: greedy longest-match put 有时间 in as
 * 有时·间 and 北京 in as 北·京, and both made the reader lie to beginners.
 */

function lexiconOf(entries: Array<string | { hanzi: string; frequency: number }>) {
  return buildLexicon(entries);
}

function split(text: string, entries: Array<string | { hanzi: string; frequency: number }>, names: string[] = []) {
  return segment(text, lexiconOf(entries), new Set(names)).map(
    (token) => `${token.text}/${token.kind}`,
  );
}

describe("segmentation", () => {
  it("prefers the likely two-word split over an unlikely long word", () => {
    // 有时间 is 有 + 时间. Greedy matching sees 有时 (sometimes) and splits 有时·间.
    const lexicon = lexiconOf([
      { hanzi: "有", frequency: 12 },
      { hanzi: "有时", frequency: 1568 },
      { hanzi: "时间", frequency: 127 },
      { hanzi: "间", frequency: 900 },
    ]);
    assert.deepEqual(
      segment("我有时间。", lexicon).map((token) => token.text),
      ["我", "有", "时间", "。"],
    );
  });

  it("still prefers a real word over its characters when it is the likelier split", () => {
    const lexicon = lexiconOf([
      { hanzi: "中", frequency: 40 },
      { hanzi: "国", frequency: 300 },
      { hanzi: "中国", frequency: 60 },
    ]);
    assert.deepEqual(
      segment("中国", lexicon).map((token) => token.text),
      ["中国"],
    );
  });

  it("never leaves a character untokenised when the lexicon has nothing", () => {
    assert.deepEqual(split("鑫", ["我"]), ["鑫/char"]);
  });

  it("treats a declared name as one token and marks it", () => {
    // 小高 is a person. Without the declaration it is 小 + 高, and 高 ("high")
    // shows up as a word a beginner does not know.
    assert.deepEqual(split("我叫小高。", ["我", "叫", "小", "高"], ["小高"]), [
      "我/word",
      "叫/word",
      "小高/name",
      "。/other",
    ]);
  });

  it("leaves the same characters as words when they are not declared a name", () => {
    assert.deepEqual(split("我叫小高。", ["我", "叫", "小", "高"]), [
      "我/word",
      "叫/word",
      "小/word",
      "高/word",
      "。/other",
    ]);
  });

  it("keeps a Chinese run whole and does not let a word straddle punctuation", () => {
    const tokens = split("中国，人", ["中国", "国人", "人"]);
    assert.deepEqual(tokens, ["中国/word", "，/other", "人/word"]);
  });

  it("reports offsets that slice the original string back together", () => {
    const text = "你好，世界！OK 中国。";
    const tokens = segment(text, lexiconOf(["你好", "世界", "中国"]));
    assert.equal(tokens.map((token) => text.slice(token.start, token.end)).join(""), text);
  });

  it("excludes names from coverage but keeps them in the text", () => {
    const tokens = segment("小高", lexiconOf(["高"]), new Set(["小高"]));
    assert.equal(contentTokens(tokens).length, 0);
    assert.deepEqual(
      nameTokens(tokens).map((token) => token.text),
      ["小高"],
    );
  });

  it("keeps the syllabus compounds whole and 一个人 in three, on the real list", () => {
    // The cost model is two tables and one constant; these are the cases that
    // were wrong when it was tuned, and the reason it is tuned that way. 可是 is
    // one word even though 可 + 是 rank better separately, because a learner
    // should meet the connector, not its parts. 一个人 stays three, because
    // joining 个人 ("individual") is a different sentence.
    const lexicon = buildLexicon(getWords());
    assert.deepEqual(
      segment("可是兔子再也没有出现", lexicon).map((token) => token.text),
      ["可是", "兔子", "再", "也", "没有", "出现"],
    );
    assert.deepEqual(
      segment("他一个人住", lexicon).map((token) => token.text),
      ["他", "一", "个", "人", "住"],
    );
  });

  it("is stable: segmenting twice gives the same split", () => {
    const lexicon = lexiconOf(["我们", "学习", "汉语", "我们学习"]);
    const text = "我们学习汉语。";
    assert.deepEqual(segment(text, lexicon), segment(text, lexicon));
  });
});
