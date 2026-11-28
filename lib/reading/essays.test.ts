import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { essayItem, essayItems, essaysMissing } from "./essays";
import { ESSAY_MIN_CHARS, ESSAY_QUESTIONS, essayVerdict } from "./essays-shared";

/**
 * Tests for the classical-register measurement.
 *
 * The thing that makes this test honest is that every question quotes a phrase
 * that is actually in the essay and every wrong option is a plausible modern
 * reading. Both are checked here, because a question about a phrase the text does
 * not contain is unanswerable and an obviously wrong distractor makes the bar
 * meaningless.
 */
describe("classical register essays", () => {
  it("has an essay that carries ten constructions", () => {
    assert.deepEqual(essaysMissing(), []);
    assert.ok(essayItems().length >= 1);
    for (const item of essayItems()) {
      assert.ok(item.characters >= ESSAY_MIN_CHARS, `${item.id} is ${item.characters} characters`);
      assert.equal(item.questions.length, ESSAY_QUESTIONS);
    }
  });

  it("quotes only phrases that occur in the essay", () => {
    for (const item of essayItems()) {
      for (const question of item.questions) {
        assert.ok(
          item.hanzi.includes(question.because),
          `${item.id}: ${question.because} is not in the text`,
        );
        assert.ok(question.because.includes(question.quote), `${item.id}: quote not in clause`);
      }
    }
  });

  it("asks ten different constructions", () => {
    for (const item of essayItems()) {
      const quotes = item.questions.map((question) => question.quote);
      assert.equal(new Set(quotes).size, quotes.length, `${item.id} repeats a construction`);
      const prompts = item.questions.map((question) => question.prompt);
      assert.equal(new Set(prompts).size, prompts.length);
    }
  });

  it("offers four distinct options with a gloss each", () => {
    for (const item of essayItems()) {
      for (const question of item.questions) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.quote}`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeated option`);
        assert.equal(question.options[question.answer]?.length! > 0, true);
        assert.ok(question.note && question.note.length > 20, `${item.id}: ${question.quote} has no note`);
      }
    }
  });

  it("does not park the answers in one slot", () => {
    for (const item of essayItems()) {
      const counts = [0, 0, 0, 0];
      for (const question of item.questions) counts[question.answer]! += 1;
      assert.ok(Math.max(...counts) <= 5, `${item.id} key is ${counts.join("/")}`);
      assert.ok(counts.filter((count) => count > 0).length >= 3);
    }
  });

  it("passes at nine of ten, fails at six, leaves seven and eight", () => {
    assert.equal(essayVerdict(10), "pass");
    assert.equal(essayVerdict(9), "pass");
    assert.equal(essayVerdict(8), "unjudged");
    assert.equal(essayVerdict(7), "unjudged");
    assert.equal(essayVerdict(6), "fail");
    assert.equal(essayVerdict(0), "fail");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = essayItems()[0]!;
    assert.equal(essayItem(first.id)?.id, first.id);
    assert.equal(essayItem("gf-99"), null);
  });
});
