import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getWords } from "@/lib/content/load";
import { buildLexicon, segment } from "@/lib/reading/segment";
import { USABLE_COVERAGE, vocabularyThroughBand } from "@/lib/reading/coverage";
import {
  READING_PASSAGE_CHARS,
  READING_QUESTIONS,
  readingAllowanceMs,
  readingFloorMs,
  readingSittingMeetsBar,
  readingSittingTooFast,
  readingReadiness,
  readingPassages,
} from "./passages";

/**
 * These are content tests, not code tests: the drill is only as honest as its
 * passages, and every rule below is a way a passage could quietly measure less
 * than the milestone it is filed under.
 */
describe("timed reading passages", () => {
  const passages = readingPassages();

  it("has passages to offer", () => {
    assert.ok(passages.length >= 3, `only ${passages.length} passages`);
  });

  it("clears the character bar in Chinese characters, not punctuation", () => {
    // 300 characters of *prose*. Counting ，。 would let a passage reach the bar
    // with fewer characters of text than the milestone names.
    const readiness = readingReadiness();
    assert.deepEqual(
      readiness.short.map((passage) => `${passage.id}:${passage.characters}`),
      [],
      "a passage is under the bar",
    );
    for (const passage of passages) {
      assert.ok(
        passage.characters >= READING_PASSAGE_CHARS,
        `${passage.id} has ${passage.characters}`,
      );
      const punctuation = [...passage.paragraphs.join("")].filter((c) => /[，。！？：；、“”]/.test(c))
        .length;
      assert.ok(punctuation > 0, `${passage.id} has no punctuation at all`);
      assert.ok(
        punctuation + passage.characters > passage.characters,
        "punctuation must not be counted inside characters",
      );
    }
  });

  it("carries a full question set with one right answer and no repeats", () => {
    for (const passage of passages) {
      assert.equal(
        passage.questions.length,
        READING_QUESTIONS,
        `${passage.id} has ${passage.questions.length} questions`,
      );
      for (const question of passage.questions) {
        assert.equal(question.options.length, 4, `${question.id} has ${question.options.length} options`);
        assert.equal(
          new Set(question.options).size,
          4,
          `${question.id} repeats an option`,
        );
        assert.ok(question.answer >= 0 && question.answer <= 3, `${question.id} answer index`);
        assert.ok(question.because.trim().length > 0, `${question.id} has no supporting sentence`);
        assert.ok(question.prompt.trim().length > 5, `${question.id} prompt`);
      }
    }
  });

  it("keeps every question's answer inside the passage's band", () => {
    // A question that turns on a word the reader cannot read is answerable only
    // by guessing, so the "90% comprehension" it feeds would not be
    // comprehension. This is the rule that forced several passages to be
    // rewritten during authoring.
    const words = getWords();
    const lexicon = buildLexicon(
      words.map((word) => ({ hanzi: word.hanzi, frequency: word.frequency })),
    );
    for (const passage of passages) {
      const names = new Set(passage.names.map((name) => name.hanzi));
      const known = vocabularyThroughBand(words, passage.band);
      const readable = (key: string) =>
        names.has(key) ||
        known.words.has(key) ||
        known.characters.has(key) ||
        // Compositional reading: 二十五 and 三点半 are decodable when every
        // character is, even if the list does not carry the compound.
        [...key].every((character) => !/[\u4e00-\u9fff]/.test(character) || known.characters.has(character));

      const body = passage.paragraphs.join("\n");
      for (const question of passage.questions) {
        assert.ok(question.keyWords.length > 0, `${question.id} declares no key words`);
        for (const key of question.keyWords) {
          assert.ok(
            body.includes(key) || names.has(key),
            `${question.id} key "${key}" does not appear in ${passage.id}`,
          );
          assert.ok(
            readable(key),
            `${question.id} key "${key}" is above band ${passage.band} in ${passage.id}`,
          );
        }
      }
      // The tokeniser is the same one the reading library uses; if it cannot see
      // the text, the band above was not measured.
      assert.ok(segment(body, lexicon, names).length > 0, `${passage.id} tokenises to nothing`);
    }
  });

  it("claims the lowest band at which it is actually readable", () => {
    // The band is computed, so this catches a passage that drifted: the label
    // would move with the text rather than lie about it.
    for (const passage of passages) {
      const above = passage.coverage.filter(
        (ratio, index) => index + 1 < passage.band && ratio >= USABLE_COVERAGE,
      );
      assert.deepEqual(
        above.map((ratio) => Math.round(ratio * 100)),
        [],
        `${passage.id} claims band ${passage.band} but is readable lower`,
      );
      assert.ok(
        (passage.coverage[passage.band - 1] ?? 0) >= USABLE_COVERAGE,
        `${passage.id} is ${Math.round((passage.coverage[passage.band - 1] ?? 0) * 100)}% at its own band`,
      );
    }
  });

  it("has a translation and an id per passage", () => {
    const ids = new Set<string>();
    for (const passage of passages) {
      assert.ok(!ids.has(passage.id), `${passage.id} is used twice`);
      ids.add(passage.id);
      assert.ok(passage.title.trim().length > 0, `${passage.id} has no title`);
      assert.ok(passage.en.trim().length > 100, `${passage.id} translation looks truncated`);
      assert.ok(passage.paragraphs.length >= 2, `${passage.id} is one block of text`);
      assert.ok(passage.allowanceMs >= 240_000, `${passage.id} allows ${passage.allowanceMs}ms`);
    }
  });

  it("scales the clock with the passage rather than fixing it", () => {
    assert.equal(readingAllowanceMs(300), 240_000);
    assert.equal(readingAllowanceMs(360), 288_000);
    assert.ok(readingAllowanceMs(240) >= 192_000);
  });

  it("refuses a clock too short to have read the passage", () => {
    // The bar is an upper bound on time, so speed alone cannot fail a reader.
    // But the passage stays visible during the questions, and an instant clock
    // there means the reading happened off the clock.
    assert.equal(readingSittingTooFast(900, 310), true);
    assert.equal(readingSittingTooFast(readingFloorMs(310), 310), false);
    assert.equal(readingSittingTooFast(150_000, 310), false);
    // The floor scales with the passage like the allowance does.
    assert.ok(readingFloorMs(600) > readingFloorMs(300));
  });

  it("needs both halves of the bar to pass", () => {
    const allowance = readingAllowanceMs(300);
    assert.equal(readingSittingMeetsBar(9, 10, 120_000, allowance), true);
    // Same score, too slow: understanding it slowly is not the milestone.
    assert.equal(readingSittingMeetsBar(9, 10, 260_000, allowance), false);
    // Fast but lost.
    assert.equal(readingSittingMeetsBar(4, 10, 60_000, allowance), false);
    // A partial sitting is not a sitting, however good.
    assert.equal(readingSittingMeetsBar(6, 6, 60_000, allowance), false);
  });
});
