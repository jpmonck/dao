import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  getCharacterRow,
  getPhoneticFamily,
  getWordsForCharacter,
  listCharacters,
  searchCharacters,
  tonelessPinyin,
} from "../content/load";

/**
 * Search is the main way anyone reaches the character browser, and a pinyin
 * search that silently misses 清 because the stored reading carries a tone mark
 * is a bug users would blame on the data. These tests pin the behaviour.
 */

describe("toneless pinyin", () => {
  it("strips every tone mark", () => {
    assert.equal(tonelessPinyin("qīng"), "qing");
    assert.equal(tonelessPinyin("qǐng"), "qing");
    assert.equal(tonelessPinyin("qìng"), "qing");
    assert.equal(tonelessPinyin("zhǎng"), "zhang");
  });

  it("folds ü so both keyboard spellings work", () => {
    assert.equal(tonelessPinyin("lǜ"), "lu");
    assert.equal(tonelessPinyin("nǚ"), "nu");
  });

  it("treats missing readings as empty", () => {
    assert.equal(tonelessPinyin(null), "");
    assert.equal(tonelessPinyin(""), "");
  });
});

describe("character search", () => {
  it("finds a character when the pinyin is typed without tones", () => {
    const results = searchCharacters("qing", 6);
    const hanzi = results.map((hit) => hit.hanzi);
    for (const expected of ["清", "请", "情", "轻"]) {
      assert.ok(hanzi.includes(expected), `expected ${expected}, got ${hanzi.join("")}`);
    }
  });

  it("ranks an exact pinyin match above a partial one", () => {
    const results = searchCharacters("qing", 8);
    assert.ok(results.length > 0);
    // All four tones share the spelling, so any of them may lead; what must not
    // happen is a gloss-only match sorting first.
    assert.equal(tonelessPinyin(results[0].pinyin), "qing");
  });

  it("answers an exact character immediately", () => {
    const results = searchCharacters("水", 5);
    assert.equal(results[0]?.hanzi, "水");
  });

  it("accepts v as ü", () => {
    const results = searchCharacters("lv", 8);
    const hanzi = results.map((hit) => hit.hanzi);
    assert.ok(
      hanzi.some((char) => tonelessPinyin(getCharacterRow(char)?.pinyin ?? "") === "lu"),
      `expected a lü syllable, got ${hanzi.join("")}`,
    );
  });

  it("returns nothing for an empty query instead of everything", () => {
    assert.deepEqual(searchCharacters("   ", 10), []);
  });
});

describe("character browsing", () => {
  it("lists characters in frequency order", () => {
    const { rows } = listCharacters({ limit: 5 });
    assert.ok(rows.length === 5);
    for (let i = 1; i < rows.length; i += 1) {
      const previous = rows[i - 1].frequencyRank ?? Number.POSITIVE_INFINITY;
      const current = rows[i].frequencyRank ?? Number.POSITIVE_INFINITY;
      assert.ok(previous <= current, `rank went backwards at ${rows[i].hanzi}`);
    }
  });

  it("never filters to an empty set for a real radical", () => {
    const water = listCharacters({ radical: "水", limit: 5 });
    assert.ok(water.total > 100, `expected many 水 characters, got ${water.total}`);
  });

  it("restricts to a single HSK band", () => {
    const { rows } = listCharacters({ band: 1, limit: 200 });
    assert.ok(rows.length > 0);
    assert.ok(rows.every((row) => row.band === 1));
  });

  it("orders a phonetic family by frequency, not by stroke count", () => {
    const family = getPhoneticFamily("青", 12);
    assert.ok(family.length >= 4);
    for (let i = 1; i < family.length; i += 1) {
      const previous = family[i - 1].frequencyRank ?? Number.POSITIVE_INFINITY;
      const current = family[i].frequencyRank ?? Number.POSITIVE_INFINITY;
      assert.ok(previous <= current, `family is not frequency-ordered at ${family[i].hanzi}`);
    }
  });

  it("finds the words a character lives in", () => {
    const words = getWordsForCharacter("清", 10);
    assert.ok(words.length > 0);
    assert.ok(words.every((word) => word.chars.includes("清")));
  });
});
