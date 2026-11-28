import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { reportItem, reportItems, reportsMissing } from "./reports";
import { REPORT_MIN_CHARS, REPORT_QUESTIONS, reportVerdict } from "./reports-shared";

/**
 * Tests for the news-report measurement.
 *
 * The unfairness this guards against: a "report" shorter than the milestone's
 * 400 characters, a question whose evidence is not in the text, a key a blind
 * clicker could ride, and a page that shows the text while the questions are up.
 */
describe("news reports", () => {
  it("has a report that carries the full bar", () => {
    assert.deepEqual(reportsMissing(), []);
    assert.ok(reportItems().length >= 1);
    for (const item of reportItems()) {
      assert.ok(item.characters >= REPORT_MIN_CHARS, `${item.id} is ${item.characters} characters`);
      assert.equal(item.questions.length, REPORT_QUESTIONS);
    }
  });

  it("asks four distinct options with the right one among them", () => {
    for (const item of reportItems()) {
      for (const question of item.questions) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.prompt}`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeated option`);
        assert.ok(question.answer >= 0 && question.answer < 4);
      }
    }
  });

  it("answers every question from a line that is in the report", () => {
    for (const item of reportItems()) {
      for (const question of item.questions) {
        assert.ok(
          item.hanzi.includes(question.because),
          `${item.id}: evidence not in the report — ${question.because}`,
        );
      }
    }
  });

  it("does not park the answer in one slot", () => {
    for (const item of reportItems()) {
      const counts = [0, 0, 0, 0];
      for (const question of item.questions) counts[question.answer]! += 1;
      assert.ok(Math.max(...counts) <= 4, `${item.id} key is ${counts.join("/")}`);
      assert.ok(counts.filter((count) => count > 0).length >= 3, `${item.id} uses few slots`);
    }
  });

  it("asks ten different facts, not the same fact twice", () => {
    for (const item of reportItems()) {
      const prompts = item.questions.map((question) => question.prompt);
      assert.equal(new Set(prompts).size, prompts.length);
      const clauses = item.questions.map((question) => question.because);
      assert.equal(new Set(clauses).size, clauses.length, `${item.id} repeats an evidence clause`);
    }
  });

  it("passes at nine of ten, fails at six, leaves seven and eight", () => {
    assert.equal(reportVerdict(10), "pass");
    assert.equal(reportVerdict(9), "pass");
    assert.equal(reportVerdict(8), "unjudged");
    assert.equal(reportVerdict(7), "unjudged");
    assert.equal(reportVerdict(6), "fail");
    assert.equal(reportVerdict(0), "fail");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = reportItems()[0]!;
    assert.equal(reportItem(first.id)?.id, first.id);
    assert.equal(reportItem("nr-99"), null);
  });
});
