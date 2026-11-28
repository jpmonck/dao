import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { askableProseItems, countProseCharacters, proseItem, proseItems } from "./prose";
import {
  PROSE_CHAR_FAIL,
  PROSE_CHAR_QUESTIONS,
  PROSE_CHAR_PASS,
  PROSE_WORD_QUESTIONS,
  proseVerdict,
} from "./prose-shared";

/**
 * Tests for the literary-page measurement.
 *
 * The unfairness this guards against: a page long enough to look like a page but
 * short enough to skim, a character question the spine cannot answer, a sample
 * that drifts back to common characters, and a word whose dictionary sense is not
 * the sense the passage uses.
 */
describe("literary pages", () => {
  it("ships a page that supplies the full sample", () => {
    const usable = askableProseItems();
    assert.ok(usable.length >= 1, "no askable page");
    for (const item of usable) {
      assert.ok(item.characters >= 400, `${item.id} is ${item.characters} characters`);
      assert.equal(item.chars.length, PROSE_CHAR_QUESTIONS);
      assert.equal(item.words.length, PROSE_WORD_QUESTIONS);
    }
  });

  it("asks only about characters beyond the 1,800 level", () => {
    // The whole discrimination of the test depends on this. If a common
    // character leaks into the sample, the pass bar silently loosens.
    for (const item of askableProseItems()) {
      const common = item.chars.filter((question) => question.band < 5);
      assert.deepEqual(common.map((question) => question.char), [], `${item.id} asks common characters`);
      assert.equal(item.tail, item.chars.length);
    }
  });

  it("offers four distinct options with the true reading among them", () => {
    for (const item of askableProseItems()) {
      for (const question of item.chars) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.char}`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeated option`);
        assert.equal(question.options[question.answerIndex], question.pinyin);
      }
      for (const question of item.words) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.word}`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeated gloss`);
        assert.equal(question.options[question.answerIndex], question.gloss);
      }
    }
  });

  it("asks each character and word once", () => {
    for (const item of askableProseItems()) {
      const chars = item.chars.map((question) => question.char);
      assert.equal(new Set(chars).size, chars.length, `${item.id} repeats a character`);
      const words = item.words.map((question) => question.word);
      assert.equal(new Set(words).size, words.length, `${item.id} repeats a word`);
    }
  });

  it("asks about words that really occur on the page", () => {
    for (const item of proseItems()) {
      for (const question of item.words) {
        assert.ok(item.hanzi.includes(question.word), `${item.id}: ${question.word} is not in the text`);
      }
    }
  });

  it("does not park the answers in one option slot", () => {
    for (const item of askableProseItems()) {
      const slots = new Set(item.chars.map((question) => question.answerIndex));
      assert.ok(slots.size >= 3, `${item.id} character answers in ${slots.size} slots`);
    }
  });

  it("counts hanzi only, so punctuation cannot pad a page", () => {
    assert.equal(countProseCharacters("　　字，。"), 1);
    assert.equal(countProseCharacters("一二三"), 3);
  });

  it("passes at thirty of thirty-four, fails at twenty-eight, leaves twenty-nine", () => {
    assert.equal(proseVerdict(34, 8), "pass");
    assert.equal(proseVerdict(PROSE_CHAR_PASS, 8), "pass");
    assert.equal(proseVerdict(34, 7), "pass");
    assert.equal(proseVerdict(PROSE_CHAR_PASS - 1, 8), "unjudged");
    assert.equal(proseVerdict(34, 4), "unjudged");
    assert.equal(proseVerdict(PROSE_CHAR_FAIL, 8), "fail");
    assert.equal(proseVerdict(34, 3), "fail");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = askableProseItems()[0]!;
    assert.equal(proseItem(first.id)?.id, first.id);
    assert.equal(proseItem("pr-99"), null);
  });
});
