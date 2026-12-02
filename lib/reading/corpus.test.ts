import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getDialogue } from "@/lib/content/dialogues";
import { USABLE_COVERAGE } from "@/lib/reading/coverage";
import { corpusSize, rankReading, readText, readingTable } from "@/lib/reading/corpus";
import { READING_BANDS } from "@/lib/reading/shared";

/**
 * The reading library is the first place the app states a number about the
 * learner's comprehension, so the queue and the text page have to agree. These
 * tests are mostly about that agreement: a dialogue advertised at 96% must not
 * say 91% when opened.
 */

describe("reading corpus", () => {
  it("has at least the dialogues and graded pieces we shipped", () => {
    const size = corpusSize();
    // A ratchet: the corpus may grow, never shrink. Dialogues are one per unit;
    // the graded library is the authored-against-a-band half.
    assert.ok(size.dialogues >= 175, `expected 175+ dialogues, got ${size.dialogues}`);
    assert.ok(size.graded >= 50, `expected 50+ graded pieces, got ${size.graded}`);
    assert.equal(size.texts, size.dialogues + size.graded);
    assert.ok(size.texts >= 225);
    assert.ok(size.characters > 18_000, `expected a real corpus, got ${size.characters}`);
    assert.ok(size.words > 10_000);
  });

  it("measures every text at every band", () => {
    const table = readingTable();
    assert.equal(table.length, corpusSize().texts);
    for (const entry of table) {
      assert.equal(entry.ratios.length, READING_BANDS.length);
      for (const ratio of entry.ratios) {
        assert.ok(ratio >= 0 && ratio <= 1, `${entry.id} has ratio ${ratio}`);
      }
      assert.ok(entry.length > 0);
    }
  });

  it("never lowers coverage as the learner's band rises", () => {
    for (const entry of readingTable()) {
      for (let index = 1; index < entry.ratios.length; index += 1) {
        assert.ok(
          entry.ratios[index]! >= entry.ratios[index - 1]! - 1e-9,
          `${entry.id} loses coverage going from band ${index} to ${index + 1}`,
        );
      }
    }
  });

  it("queues only what clears the threshold, and puts everything else in study", () => {
    for (const band of READING_BANDS) {
      const { queue, study } = rankReading(band);
      assert.equal(queue.length + study.length, corpusSize().texts);
      for (const text of queue) {
        assert.ok(text.coverage.ratio >= USABLE_COVERAGE, `${text.id} at band ${band} should not be queued`);
      }
      for (const text of study) {
        assert.ok(text.coverage.ratio < USABLE_COVERAGE);
      }
    }
  });

  it("does not queue text by band alone: a harder readable text outranks an easier one", () => {
    const { queue } = rankReading(1);
    assert.ok(queue.length > 1);
    // The first few must all be readable; the ranking is by coverage, then band.
    for (let index = 1; index < Math.min(queue.length, 20); index += 1) {
      const previous = queue[index - 1]!;
      const current = queue[index]!;
      assert.ok(previous.coverage.ratio >= current.coverage.ratio - 1e-9);
    }
  });

  it("agrees with itself: the queue number and the text page number are the same", () => {
    for (const band of [1, 3, 5, 7]) {
      const { queue } = rankReading(band);
      for (const text of queue.slice(0, 12)) {
        const view = readText(text.id, band);
        assert.ok(view, `${text.id} should open at band ${band}`);
        assert.equal(
          view.coverage.ratio.toFixed(4),
          text.coverage.ratio.toFixed(4),
          `${text.id} at band ${band}: queue said ${text.coverage.ratio}, page said ${view.coverage.ratio}`,
        );
      }
    }
  });

  it("reconstructs the original text exactly from the tokens", () => {
    for (const id of ["hsk1-u001", "hsk3-u010", "hsk7-u020"]) {
      const view = readText(id, 3);
      assert.ok(view, `${id} should exist`);
      view.turns.forEach((turn, index) => {
        assert.equal(turn.tokens.map((token) => token.text).join(""), view.text.turns[index]!.hanzi);
      });
    }
  });

  it("marks exactly the unknown words it lists in the glossary", () => {
    const view = readText("hsk2-u001", 1);
    assert.ok(view);
    const marked = new Set<string>();
    for (const turn of view.turns) {
      for (const token of turn.tokens) if (!token.known && token.kind !== "other") marked.add(token.text);
    }
    assert.deepEqual(
      [...marked].sort(),
      view.glossary.map((entry) => entry.text).sort(),
    );
    // Unit 1 of Band 2 introduces its own words to a Band 1 reader, so the
    // glossary is the unit's vocabulary — but the declared names are not words
    // to study and must never appear there.
    assert.ok(marked.has("帮"));
    for (const noun of view.names) assert.ok(!marked.has(noun.hanzi));
  });

  it("gives an unknown word its pinyin and gloss when the lexicon has them", () => {
    const view = readText("hsk2-u001", 1);
    assert.ok(view);
    const entry = view.glossary.find((item) => item.text === "帮");
    assert.ok(entry);
    assert.ok(entry.pinyin && entry.pinyin.length > 0, "expected pinyin for 帮");
    assert.ok(entry.gloss && entry.gloss.length > 0, "expected a gloss for 帮");
  });

  it("returns null for a text that does not exist", () => {
    assert.equal(readText("nope-u999", 1), null);
  });

  it("lists both senses when the syllabus carries a hanzi twice", () => {
    // 花 is two rows in the syllabus: the flower and the verb "to spend". A
    // reader who met 农民没有花力气就得到一只兔子 was told 花 means "flower", which
    // is true and useless. The gloss is a dictionary entry, so it lists the
    // senses the syllabus has; it does not claim to have resolved the sentence.
    const view = readText("rd-b7-51", 1);
    assert.ok(view);
    const entry = view.glossary.find((item) => item.text === "花");
    assert.ok(entry, "expected 花 in the glossary");
    assert.match(entry.gloss ?? "", /flower/);
    assert.match(entry.gloss ?? "", /spend/);
  });

  it("stays readable at the band it was written for", () => {
    // The dialogues were authored under a unit vocabulary constraint. They are
    // not perfectly clean: a handful carry one word from just above their band
    // (hsk1-u007 uses 一起, an HSK 2 word), which is the intended new-word load,
    // not a violation. What must hold is that every dialogue clears the reading
    // threshold at its own band, or it is not comprehensible input at all.
    for (const band of READING_BANDS) {
      const { queue, study } = rankReading(band);
      const own = [...queue, ...study].filter((text) => text.band === band);
      assert.ok(own.length > 0, `expected band-${band} text`);
      for (const text of own) {
        assert.ok(
          text.coverage.ratio >= USABLE_COVERAGE,
          `${text.id} is only ${(text.coverage.ratio * 100).toFixed(1)}% at its own band`,
        );
      }
    }
  });

  it("does not count proper nouns as vocabulary", () => {
    // 北京 is not in the HSK word list. A text about living in 北京 must not
    // tell a beginner that 北京 is a word they are missing: it is a declared
    // name, marked as a name and kept out of the glossary.
    const beijing = readText("hsk2-u020", 2);
    assert.ok(beijing);
    assert.ok(!beijing.glossary.some((entry) => entry.text === "北京"));
    const nameTokens = beijing.turns.flatMap((turn) =>
      turn.tokens.filter((token) => token.kind === "name"),
    );
    assert.deepEqual(new Set(nameTokens.map((token) => token.text)), new Set(["北京"]));
    assert.ok(beijing.names.some((noun) => noun.hanzi === "北京"));

    // Band 1 is written without undeclared proper nouns. A name cannot be
    // segmented from the vocabulary taught in the first twenty units, so it has
    // to be declared on the dialogue to be readable at all — and even then it
    // must stay out of the glossary, because a name is never a word to study.
    for (const unitId of ["hsk1-u001", "hsk1-u006", "hsk1-u011"]) {
      const text = readText(unitId, 1);
      assert.ok(text, `${unitId} should be readable at band 1`);
      const declared = new Set(
        (getDialogue(unitId)?.names ?? []).map((noun) => noun.hanzi),
      );
      for (const noun of text.names) {
        assert.ok(declared.has(noun.hanzi), `${unitId} invented the name ${noun.hanzi}`);
      }
      for (const entry of text.glossary) {
        assert.ok(!declared.has(entry.text), `${unitId} glossed the name ${entry.text}`);
      }
    }
  });
});
