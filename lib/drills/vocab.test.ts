import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { VOCAB_LEVELS, VOCAB_SLICES } from "@/lib/drills/local-log";
import {
  VOCAB_CANDIDATE_LEVELS,
  VOCAB_ITEMS_PER_SET,
  generateVocab,
  vocabCoverage,
  vocabCorpusSize,
  vocabFeasibility,
  vocabLevelReport,
  vocabOrderSource,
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
    for (const level of VOCAB_LEVELS) {
      const items = generateVocab({ level, seed: 1 });
      assert.equal(items.length, VOCAB_ITEMS_PER_SET, `level ${level}`);
      const perSlice = new Array(VOCAB_SLICES).fill(0) as number[];
      for (const item of items) perSlice[item.slice] = (perSlice[item.slice] ?? 0) + 1;
      assert.deepEqual(perSlice, new Array(VOCAB_SLICES).fill(4), `level ${level} slices`);
    }
  });

  it("never asks a word above the level being tested", () => {
    for (const level of VOCAB_LEVELS) {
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

  it("is deep enough for the largest milestone", () => {
    // The order used to stop at 10,068 — the syllabus list — which is why
    // lexicon.20000 was refused. It now comes from a 50,000-word corpus.
    assert.ok(vocabCorpusSize() >= 20_000, `order stops at ${vocabCorpusSize()}`);
  });

  it("writes pinyin with tone marks, not digits", () => {
    // The order comes from CC-CEDICT, whose pinyin field is numeric; a drill
    // that showed `nu3 li4` would be teaching the ASCII spelling of a word.
    const pool = vocabPool();
    const numeric = pool.filter((row) => /\d/.test(row.pinyin));
    assert.deepEqual(
      numeric.slice(0, 5).map((row) => `${row.hanzi} ${row.pinyin}`),
      [],
      "numeric pinyin leaked into the order",
    );
    const marked = pool.filter((row) => /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü]/.test(row.pinyin));
    assert.ok(marked.length > pool.length / 2, `only ${marked.length} of ${pool.length} carry a tone mark`);
    // Neutral tone stays bare, as it should.
    assert.equal(pool.find((row) => row.hanzi === "的")?.pinyin, "de");
  });

  it("ranks every word once, in ascending order, with a gloss", () => {
    const pool = vocabPool();
    const ranks = new Set<number>();
    let previous = 0;
    for (const row of pool) {
      assert.ok(row.rank > previous, `${row.hanzi} at ${row.rank} after ${previous}`);
      previous = row.rank;
      assert.equal(ranks.has(row.rank), false, `rank ${row.rank} used twice`);
      ranks.add(row.rank);
      assert.ok(row.gloss.trim().length > 0, `${row.hanzi} has an empty gloss`);
      assert.match(row.hanzi, /^[\u4e00-\u9fff]+$/, `${row.hanzi} is not Chinese`);
    }
    assert.equal(ranks.size, pool.length);
  });

  it("records where the order came from", () => {
    // A number that says "you know 12,000 words" is only checkable if the list
    // it was measured against can be identified later.
    const source = vocabOrderSource();
    assert.ok(source, "the order has no provenance");
    assert.match(source!.licence, /MIT/i);
    assert.match(source!.sha256, /^[0-9a-f]{64}$/);
    assert.equal(source!.stats.kept, vocabCorpusSize());
    assert.ok(source!.stats.droppedWithoutGloss > 0, "phrases should be dropped, not invented");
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

  it("can test 20,000 with headroom rather than one word spare", () => {
    // Two disjoint sets of forty items is eight per slice; at 20,000 the slices
    // are 4,000 ranks wide, so the order needs to run past 20,000 or the top
    // slice is the only place the sample can come from.
    const feasibility = vocabFeasibility(20_000);
    assert.equal(feasibility.feasible, true);
    assert.equal(feasibility.shortfall, 0);
    assert.ok(
      feasibility.orderEndsAt > 20_000,
      `the order stops at ${feasibility.orderEndsAt}, so 20,000 is not samplable`,
    );
    assert.ok(feasibility.minPerSlice >= feasibility.requiredPerSlice);
    assert.equal(feasibility.slices[feasibility.slices.length - 1]!.to, 20_000);
  });

  it("offers every level the milestones name, and nothing else", () => {
    const report = vocabLevelReport();
    assert.deepEqual(
      report.map((row) => row.level),
      [...VOCAB_CANDIDATE_LEVELS],
    );
    // Both directions: an offered level must be samplable, and a samplable
    // level must not be left out of the drill.
    for (const row of report) {
      const offered = (VOCAB_LEVELS as readonly number[]).includes(row.level);
      assert.equal(offered, row.feasible, `level ${row.level}: offered=${offered} feasible=${row.feasible}`);
    }
  });
});
