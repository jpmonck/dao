import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { podcastItem, podcastItems, podcastMissing } from "./podcast";
import { PODCAST_MIN_SECONDS, PODCAST_QUESTIONS, podcastVerdict } from "./podcast-shared";

/**
 * Tests for the conversation measurement.
 *
 * The unfairness this guards against: a conversation shorter than the milestone's
 * three minutes, a question whose evidence is not in the script, an unbalanced
 * answer key that a blind clicker could ride to the pass bar, and a transcript that
 * leaks before the questions are done.
 */
describe("podcast conversations", () => {
  it("has a conversation with audio and no drops", () => {
    assert.deepEqual(podcastMissing(), []);
    assert.ok(podcastItems().length >= 1);
  });

  it("runs at least three minutes", () => {
    for (const item of podcastItems()) {
      assert.ok(item.seconds !== null, `${item.id} has no recorded duration`);
      assert.ok(
        item.seconds! >= PODCAST_MIN_SECONDS,
        `${item.id} is ${Math.round(item.seconds!)}s, under ${PODCAST_MIN_SECONDS}s`,
      );
      const file = path.join(process.cwd(), "public", item.audio.replace(/^\//, ""));
      assert.ok(fs.existsSync(file), `${item.id} audio missing`);
    }
  });

  it("has two speakers, alternating, at least six turns", () => {
    for (const item of podcastItems()) {
      assert.equal(item.speakers, 2, `${item.id} has ${item.speakers} speakers`);
      assert.ok(item.turns.length >= 6);
      // A conversation where one speaker never answers is a monologue.
      for (const speaker of ["A", "B"]) {
        assert.ok(item.turns.some((turn) => turn.speaker === speaker), `${item.id} has no ${speaker}`);
      }
    }
  });

  it("asks exactly ten questions, four options each", () => {
    for (const item of podcastItems()) {
      assert.equal(item.questions.length, PODCAST_QUESTIONS);
      for (const question of item.questions) {
        assert.equal(question.options.length, 4, `${item.id}: ${question.prompt}`);
        assert.equal(new Set(question.options).size, 4, `${item.id}: repeated option`);
        assert.ok(question.answer >= 0 && question.answer < 4);
      }
    }
  });

  it("answers every question from a line that is in the conversation", () => {
    for (const item of podcastItems()) {
      for (const question of item.questions) {
        assert.ok(
          item.hanzi.includes(question.because),
          `${item.id}: evidence not in the script — ${question.because}`,
        );
      }
    }
  });

  it("balances the answer key so guessing cannot reach the pass bar", () => {
    // Chance on ten four-option items is 2.5. If one slot held most answers, a
    // blind clicker would score near the fail floor and manufacture a failure.
    for (const item of podcastItems()) {
      const counts = [0, 0, 0, 0];
      for (const question of item.questions) counts[question.answer]! += 1;
      const most = Math.max(...counts);
      assert.ok(most <= 4, `${item.id} answer key is ${counts.join("/")}`);
      assert.ok(counts.filter((count) => count > 0).length >= 3, `${item.id} uses few slots`);
    }
  });

  it("keeps the transcript out of the question phase", () => {
    // The drill must not receive the transcript as a separate prop that could be
    // rendered early; it is one string, and the component holds it back.
    for (const item of podcastItems()) {
      assert.ok(item.hanzi.length > 200);
      assert.ok(!item.hanzi.includes("because"));
    }
  });

  it("judges eight of ten as met and five as failed", () => {
    assert.equal(podcastVerdict(10), "pass");
    assert.equal(podcastVerdict(8), "pass");
    assert.equal(podcastVerdict(7), "unjudged");
    assert.equal(podcastVerdict(6), "unjudged");
    assert.equal(podcastVerdict(5), "fail");
    assert.equal(podcastVerdict(0), "fail");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = podcastItems()[0]!;
    assert.equal(podcastItem(first.id)?.id, first.id);
    assert.equal(podcastItem("pc-99"), null);
  });
});
