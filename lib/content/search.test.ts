import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getGrammarForWord, searchGrammar, searchWords } from "./load";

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


describe("searchGrammar", () => {
  it("returns nothing for an empty query", () => {
    assert.deepEqual(searchGrammar(""), []);
    assert.deepEqual(searchGrammar("  "), []);
  });

  it("finds a point by its Chinese title or pattern", () => {
    const hits = searchGrammar("把");
    assert.ok(hits.length > 0, "expected grammar hits for 把");
    assert.ok(hits.some((hit) => hit.pattern?.includes("把")));
    assert.ok(hits.every((hit) => hit.title.length > 0));
  });

  it("finds a point by an English term", () => {
    const hits = searchGrammar("result complement");
    assert.ok(hits.length > 0, "expected grammar hits for result complement");
  });

  it("strips the syllabus sense digit from displayed titles", () => {
    const hits = searchGrammar("都");
    assert.ok(hits.length > 0);
    assert.ok(hits.every((hit) => !/\d$/.test(hit.title)));
  });

  it("respects the limit", () => {
    assert.ok(searchGrammar("了", 4).length <= 4);
  });
});


describe("getGrammarForWord", () => {
  it("returns nothing without a word", () => {
    assert.deepEqual(getGrammarForWord(""), []);
  });

  it("finds grammar points at or below the word's band", () => {
    const hits = getGrammarForWord("了", 1, 4);
    assert.ok(hits.length > 0, "expected grammar points using 了");
    assert.ok(hits.every((point) => point.band <= 1));
  });

  it("respects the limit", () => {
    assert.ok(getGrammarForWord("了", 7, 2).length <= 2);
  });
});
