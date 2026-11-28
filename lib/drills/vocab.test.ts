import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { VOCAB_SLICES } from "@/lib/drills/local-log";
import {
  VOCAB_ITEMS_PER_SET,
  generateVocab,
  vocabCoverage,
  vocabCorpusSize,
  vocabPool,
  vocabSlices,
} from "./vocab";

describe("vocabulary size items", () => {
  it("walks the frequency order from the most frequent word", () => {
    const pool = vocabPool();
    assert.ok(pool.length > 5_000, `pool of ${pool.length}`);
    assert.equal(pool[0]!.rank, 1);
    assert.equal(pool[0]!.hanzi, "的");
  });

  it("never offers a cross-reference as a sense", () => {
    const pool = vocabPool();
    const pointers = pool.filter((row) =>
      /^(see |variant of|used in|same as|always written|erhua)\b/i.test(row.gloss),
    );
    assert.deepEqual(
      pointers.slice(0, 5).map((row) => `${row.hanzi}: ${row.gloss}`),
      [],
      "a gloss that points at another entry cannot be an option",
    );
  });

  it("offers twenty words, four from each slice of the level", () => {
    for (const level of [500, 1500, 4000, 9000] as const) {
      const items = generateVocab({ level, seed: 1 });
      assert.equal(items.length, VOCAB_ITEMS_PER_SET, `level ${level}`);
      const perSlice = new Array(VOCAB_SLICES).fill(0) as number[];
      for (const item of items) perSlice[item.slice] = (perSlice[item.slice] ?? 0) + 1;
      assert.deepEqual(perSlice, new Array(VOCAB_SLICES).fill(4), `level ${level} slices`);
    }
  });

  it("never asks a word above the level being tested", () => {
    for (const level of [500, 1500, 4000, 9000] as const) {
      const slices = vocabSlices(level);
      for (const item of generateVocab({ level, seed: 3 })) {
        const range = slices[item.slice]!;
        assert.ok(
          item.rank >= range.from && item.rank <= range.to,
          `${item.hanzi} at ${item.rank} is outside slice ${item.slice}`,
        );
        assert.ok(item.rank <= level, `${item.hanzi} at ${item.rank} is past ${level}`);
      }
    }
  });

  it("puts the right sense among four options, once", () => {
    for (const item of generateVocab({ level: 1500, seed: 4 })) {
      assert.equal(item.glossOptions.length, 4, item.hanzi);
      assert.equal(item.glossOptions[item.glossIndex], item.gloss);
      assert.equal(
        item.glossOptions.filter((option) => option === item.gloss).length,
        1,
        `${item.hanzi} repeats its own answer`,
      );
      assert.equal(new Set(item.glossOptions).size, 4, `${item.hanzi} repeats a distractor`);
    }
  });

  it("does not repeat a word inside one set", () => {
    for (const level of [500, 9000] as const) {
      const items = generateVocab({ level, seed: 2 });
      assert.equal(new Set(items.map((item) => item.wordId)).size, items.length);
      assert.equal(new Set(items.map((item) => item.hanzi)).size, items.length);
    }
  });

  it("walks to words the previous set did not ask", () => {
    for (const level of [500, 1500, 4000, 9000] as const) {
      const first = generateVocab({ level, seed: 1 });
      const second = generateVocab({ level, seed: 2 });
      const overlap = first.filter((item) =>
        second.some((other) => other.wordId === item.wordId),
      );
      assert.deepEqual(
        overlap.map((item) => item.hanzi),
        [],
        `level ${level} repeated words`,
      );
    }
  });

  it("gives the same set for the same seed", () => {
    const once = generateVocab({ level: 1500, seed: 9 }).map((item) => item.wordId);
    const twice = generateVocab({ level: 1500, seed: 9 }).map((item) => item.wordId);
    assert.deepEqual(once, twice);
  });

  it("counts only words it can actually ask", () => {
    const coverage = vocabCoverage(500);
    assert.equal(coverage.level, 500);
    assert.ok(coverage.pool > 400, `only ${coverage.pool}`);
    assert.ok(coverage.pool <= 500);
    assert.equal(
      coverage.slices.reduce((sum, slice) => sum + slice.words, 0),
      coverage.pool,
    );
    for (const slice of coverage.slices) {
      assert.ok(slice.words >= 20, `slice ${slice.from}-${slice.to} has ${slice.words}`);
    }
  });

  it("reports a corpus smaller than the largest milestone stack", () => {
    // The 20,000-word milestone is deliberately not testable: this is the
    // number that says so, and the page quotes it.
    assert.ok(vocabCorpusSize() > 9_000);
    assert.ok(vocabCorpusSize() < 20_000);
  });
});
