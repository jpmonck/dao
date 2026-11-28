import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getWords } from "@/lib/content/load";
import { VOCAB_LEVELS, VOCAB_SLICES } from "@/lib/drills/local-log";
import {
  VOCAB_CANDIDATE_LEVELS,
  VOCAB_ITEMS_PER_SET,
  generateVocab,
  vocabCoverage,
  vocabCorpusSize,
  vocabFeasibility,
  vocabLevelReport,
  vocabPool,
  vocabSlices,
  vocabUnranked,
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

  it("keeps the words with no corpus rank out of the order", () => {
    // 1,000,000 in the HSK list means "unranked", not "rarest". 面条儿 and
    // 公交车 carry it; sorting on the number alone would file them with a
    // literary essay's vocabulary and count them as words that can be asked.
    const unranked = vocabUnranked();
    assert.ok(unranked.length > 0);

    const pool = vocabPool();
    const unrankedHanzi = new Set(unranked.map((word) => word.hanzi));
    const placed = pool.filter((row) => unrankedHanzi.has(row.hanzi));
    assert.deepEqual(placed.map((row) => row.hanzi), [], "an unranked word was placed in the order");

    // Every word that carries a frequency value is either ranked or reported:
    // nothing is dropped silently.
    const carried = getWords().filter(
      (word) => typeof word.frequency === "number" && word.frequency > 0,
    ).length;
    assert.equal(
      vocabCorpusSize() + unranked.length,
      carried,
      "ranked + unranked should account for every word with a frequency value",
    );

    // And the order really does stop where the count says it does.
    const deepest = pool.reduce((high, row) => Math.max(high, row.rank), 0);
    assert.ok(deepest <= vocabCorpusSize(), `rank ${deepest} exceeds the order`);
  });

  it("offers only levels the corpus can fill", () => {
    // The constant and the data can drift: add a level the list cannot reach and
    // the drill returns four items for three slices and an empty one for the
    // rest, which reads as a test and measures nothing in that fifth.
    for (const level of VOCAB_LEVELS) {
      const feasibility = vocabFeasibility(level);
      assert.ok(feasibility.feasible, `level ${level} is offered but not feasible`);
      assert.equal(feasibility.shortfall, 0, `level ${level} shortfall`);
      for (const slice of feasibility.slices) {
        assert.ok(
          slice.words >= feasibility.requiredPerSlice,
          `level ${level} slice ${slice.from}-${slice.to} has ${slice.words}`,
        );
      }
    }
  });

  it("says why 20,000 cannot be tested yet, in numbers", () => {
    // When a 20k list lands, this test fails, and the failure is the reminder to
    // add 20000 to VOCAB_LEVELS and to the evidence loop rather than to leave a
    // stale denial on the page.
    const feasibility = vocabFeasibility(20_000);
    assert.equal(feasibility.feasible, false);
    assert.ok(feasibility.shortfall > 0);
    assert.ok(
      feasibility.orderEndsAt < 20_000,
      `the order reaches ${feasibility.orderEndsAt}, so 20,000 should be offered`,
    );

    const empty = feasibility.slices.filter((slice) => slice.words === 0);
    assert.ok(empty.length > 0, "expected at least one slice past the end of the list");
    // Slices past the end sit at the top of the range, not scattered through it.
    assert.equal(empty[empty.length - 1]!.to, 20_000);
  });

  it("reports every milestone level, testable or not", () => {
    const report = vocabLevelReport();
    assert.deepEqual(
      report.map((row) => row.level),
      [...VOCAB_CANDIDATE_LEVELS],
    );
    for (const level of VOCAB_LEVELS) {
      assert.ok(
        report.find((row) => row.level === level)?.feasible,
        `level ${level} missing or infeasible`,
      );
    }
    // Nothing is excluded for a reason the data does not show: a level that is
    // not offered has to be one the corpus cannot fill.
    for (const row of report) {
      const offered = (VOCAB_LEVELS as readonly number[]).includes(row.level);
      if (!offered) {
        assert.equal(row.feasible, false, `level ${row.level} is feasible but not offered`);
      }
    }
  });
});
