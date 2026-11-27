import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { searchWords } from "./load";

describe("searchWords", () => {
  it("returns nothing for an empty or whitespace query", () => {
    assert.deepEqual(searchWords(""), []);
    assert.deepEqual(searchWords("   "), []);
  });

  it("finds a word by hanzi", () => {
    const hits = searchWords("你好");
    assert.ok(hits.length > 0, "expected at least one hit for 你好");
    assert.equal(hits[0]?.hanzi, "你好");
    assert.equal(hits[0]?.band, 1);
    assert.ok(hits[0]?.unitId.startsWith("hsk1-"));
  });

  it("finds a word by marked pinyin", () => {
    const hits = searchWords("nǐ hǎo");
    assert.ok(hits.some((hit) => hit.hanzi === "你好"));
  });

  it("finds a word by numeric pinyin", () => {
    const hits = searchWords("ni3 hao3");
    assert.ok(hits.some((hit) => hit.hanzi === "你好"));
  });

  it("finds a word by English gloss and reports a usable gloss", () => {
    const hits = searchWords("hello");
    assert.ok(hits.length > 0, "expected at least one hit for hello");
    assert.ok(hits.every((hit) => typeof hit.gloss === "string"));
    assert.ok(hits.some((hit) => hit.gloss.length > 0));
  });

  it("respects the limit", () => {
    const hits = searchWords("a", 5);
    assert.ok(hits.length <= 5);
  });
});
