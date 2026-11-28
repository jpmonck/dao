import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { newsItems, askableNewsItems, countNewsCharacters, newsItem } from "./news";
import {
  NEWS_CHAR_QUESTIONS,
  NEWS_MIN_CHARS,
  NEWS_WORD_QUESTIONS,
  newsVerdict,
} from "./news-shared";

/**
 * Content tests for the unseen-news measurement.
 *
 * The failure these guard against is a question that cannot be answered fairly:
 * a pinyin that is not the reading in this text, a gloss that is a sense the text
 * does not use, or a sample too short to express the bar.
 */
describe("unseen news items", () => {
  it("ships four askable items", () => {
    assert.ok(newsItems().length >= 4);
    assert.equal(askableNewsItems().length, newsItems().length);
  });

  it("gives every item at least 150 hanzi, punctuation excluded", () => {
    for (const item of newsItems()) {
      assert.ok(
        item.characters >= NEWS_MIN_CHARS,
        `${item.id} has ${item.characters} hanzi, under the milestone's ${NEWS_MIN_CHARS}`,
      );
      // The count must ignore punctuation: a passage padded with commas is not a
      // longer text.
      assert.equal(item.characters, countNewsCharacters(item.hanzi));
    }
  });

  it("asks twenty characters and ten compounds per item", () => {
    for (const item of newsItems()) {
      assert.equal(item.chars.length, NEWS_CHAR_QUESTIONS, `${item.id} characters`);
      assert.equal(item.words.length, NEWS_WORD_QUESTIONS, `${item.id} compounds`);
    }
  });

  it("draws every character from the item itself, without repeats", () => {
    for (const item of newsItems()) {
      const seen = new Set<string>();
      for (const question of item.chars) {
        assert.ok(item.hanzi.includes(question.char), `${item.id}: ${question.char} not in text`);
        assert.equal(seen.has(question.char), false, `${item.id}: ${question.char} asked twice`);
        seen.add(question.char);
      }
    }
  });

  it("puts the answer in the options exactly once", () => {
    for (const item of newsItems()) {
      for (const question of [...item.chars, ...item.words]) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.id} has a short option list`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: ${question.id} repeats an option`);
        assert.equal(
          question.options[question.answerIndex],
          "pinyin" in question ? (question as { pinyin: string }).pinyin : (question as { gloss: string }).gloss,
        );
      }
    }
  });

  it("does not put the answer in one position across an item", () => {
    // A learner who never reads the text should not be able to learn "pick B".
    for (const item of newsItems()) {
      const positions = new Set([...item.chars, ...item.words].map((q) => q.answerIndex));
      assert.ok(positions.size >= 3, `${item.id} answers sit in ${positions.size} positions`);
    }
  });

  it("asks only compounds that appear in the text", () => {
    for (const item of newsItems()) {
      for (const question of item.words) {
        assert.ok(item.hanzi.includes(question.word), `${item.id}: ${question.word} not in text`);
        assert.ok(question.word.length >= 2, `${item.id}: ${question.word} is a single character`);
      }
    }
  });

  it("keeps a near miss unjudged rather than failed", () => {
    // 18 of 20 (90%) and 7 of 10 (70%): met neither bar, crossed no floor.
    assert.equal(newsVerdict(18, 7), "unjudged");
    assert.equal(newsVerdict(19, 8), "pass");
    assert.equal(newsVerdict(20, 10), "pass");
    assert.equal(newsVerdict(13, 10), "fail");
    assert.equal(newsVerdict(20, 4), "fail");
  });

  it("resolves an item by id and refuses an unknown one", () => {
    const first = newsItems()[0]!;
    assert.equal(newsItem(first.id)?.id, first.id);
    assert.equal(newsItem("nw-99"), null);
  });
});
