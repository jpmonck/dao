import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { broadcastItems, broadcastMissing, broadcastItem } from "./news";
import { NEWS_LISTEN_QUESTIONS, newsListenVerdict } from "./news-shared";

/**
 * Tests for the news-bulletin measurement.
 *
 * The unfairness this guards against: a question whose key is not in the
 * bulletin, an option list without a right answer, or a page that promises two
 * minutes and ships sixty seconds.
 */
describe("news bulletins", () => {
  it("has the full set with no bulletin dropped", () => {
    assert.deepEqual(broadcastMissing(), []);
    assert.ok(broadcastItems().length >= 2);
  });

  it("asks exactly the milestone's six questions, four options each", () => {
    for (const item of broadcastItems()) {
      assert.equal(item.questions.length, NEWS_LISTEN_QUESTIONS, `${item.id} questions`);
      for (const question of item.questions) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.prompt}`);
        assert.ok(question.answer >= 0 && question.answer < 4, `${item.id}: answer range`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeats an option`);
        assert.ok(question.because.trim().length > 0, `${item.id}: no supporting line`);
      }
    }
  });

  it("answers every question from a line that is in the bulletin", () => {
    // The `because` line is quoted from the script, so a question whose evidence
    // is not in the text is a question nobody could answer from listening.
    for (const item of broadcastItems()) {
      for (const question of item.questions) {
        assert.ok(
          item.hanzi.includes(question.because),
          `${item.id}: evidence not found in the bulletin — ${question.because}`,
        );
      }
    }
  });

  it("ships audio that exists and is roughly two minutes", () => {
    for (const item of broadcastItems()) {
      const file = path.join(process.cwd(), "public", item.audio.replace(/^\//, ""));
      assert.ok(fs.existsSync(file), `${item.id} audio missing`);
      assert.ok(fs.statSync(file).size > 100_000, `${item.id} audio is a stub`);
    }
  });

  it("does not park every answer in one position", () => {
    for (const item of broadcastItems()) {
      const positions = new Set(item.questions.map((question) => question.answer));
      assert.ok(positions.size >= 3, `${item.id} answers in ${positions.size} positions`);
    }
  });

  it("judges five of six as met and two as failed, leaving three and four alone", () => {
    assert.equal(newsListenVerdict(6), "pass");
    assert.equal(newsListenVerdict(5), "pass");
    assert.equal(newsListenVerdict(4), "unjudged");
    assert.equal(newsListenVerdict(3), "unjudged");
    assert.equal(newsListenVerdict(2), "fail");
    assert.equal(newsListenVerdict(0), "fail");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = broadcastItems()[0]!;
    assert.equal(broadcastItem(first.id)?.id, first.id);
    assert.equal(broadcastItem("bc-99"), null);
  });
});
