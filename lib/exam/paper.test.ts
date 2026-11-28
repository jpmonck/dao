import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { buildPaper, paperItemCount, paperSeconds } from '@/lib/exam/paper';
import { scorePaper, SECTION_REMEDY, type ScorablePaper } from '@/lib/exam/score';
import type { HskBand } from '@/content/schema';

/**
 * Papers and their scoring.
 *
 * The invariants here are about not shipping an unanswerable question: an
 * option list without its own answer in it, or a pass mark that does not match
 * the real exam's 60%, would both be silent failures a learner would blame
 * themselves for.
 */

const BANDS: HskBand[] = [1, 2, 3, 4, 5, 6, 7];

describe("practice papers", () => {
  it("builds a paper for every band with a listening and a reading section", () => {
    for (const band of BANDS) {
      const paper = buildPaper({ band, seed: 1 });
      const kinds = paper.sections.map((section) => section.kind);
      assert.ok(kinds.includes("listening"), `band ${band} has no listening`);
      assert.ok(kinds.includes("reading"), `band ${band} has no reading`);
      assert.ok(paperItemCount(paper) > 0);
      assert.ok(paperSeconds(paper) > 0);
    }
  });

  it("adds a writing section from HSK 3 up, where dictation can stand in", () => {
    for (const band of [1, 2] as HskBand[]) {
      assert.ok(!buildPaper({ band, seed: 1 }).sections.some((s) => s.kind === "writing"));
    }
    for (const band of [3, 4, 5, 6, 7] as HskBand[]) {
      assert.ok(
        buildPaper({ band, seed: 1 }).sections.some((s) => s.kind === "writing"),
        `band ${band} has no writing section`,
      );
    }
  });

  it("never ships a choice item whose answer is not among its options", () => {
    for (const band of BANDS) {
      const paper = buildPaper({ band, seed: 3 });
      for (const section of paper.sections) {
        for (const item of section.items) {
          if (item.kind !== "choice") continue;
          assert.ok(item.options.length >= 3, `${item.id} has ${item.options.length} options`);
          assert.ok(
            item.answerIndex >= 0 && item.answerIndex < item.options.length,
            `${item.id} points at option ${item.answerIndex}`,
          );
          assert.equal(
            new Set(item.options).size,
            item.options.length,
            `${item.id} repeats an option`,
          );
        }
      }
    }
  });

  it("gives every item a unique id across the whole paper", () => {
    const paper = buildPaper({ band: 4, seed: 2 });
    const ids = paper.sections.flatMap((section) => section.items.map((item) => item.id));
    assert.equal(new Set(ids).size, ids.length);
  });

  it("keeps the real exam's pass mark", () => {
    // 120/200 and 180/300 are both exactly 60%; anything else here would be
    // inventing a standard.
    for (const band of BANDS) assert.equal(buildPaper({ band, seed: 1 }).passShare, 0.6);
  });

  it("fills the reading section instead of shrinking it", () => {
    // The grammar corpus cannot always supply a full cloze set at a band. The
    // section is topped up from the dialogue corpus rather than silently
    // getting shorter, which would make one band's paper easier than another's.
    for (const band of BANDS) {
      const paper = buildPaper({ band, seed: 5 });
      const reading = paper.sections.find((section) => section.kind === "reading");
      assert.ok(reading);
      assert.ok(reading.items.length >= 6, `band ${band} reading has only ${reading.items.length}`);
    }
  });
});

describe("scoring", () => {
  const paper: ScorablePaper = {
    sections: [
      { kind: "listening", label: "Listening", items: [{ id: "l1" }, { id: "l2" }, { id: "l3" }, { id: "l4" }] },
      { kind: "reading", label: "Reading", items: [{ id: "r1" }, { id: "r2" }, { id: "r3" }, { id: "r4" }] },
      { kind: "writing", label: "Writing", items: [{ id: "w1" }] },
    ],
    pointsPerItem: 1,
    passShare: 0.6,
  };

  it("passes exactly at the pass mark and not a point below it", () => {
    const exact: ScorablePaper = {
      sections: [
        { kind: "listening", label: "Listening", items: [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "e" }] },
      ],
      pointsPerItem: 1,
      passShare: 0.6,
    };
    const threeOfFive = new Map([["a", true], ["b", true], ["c", true], ["d", false], ["e", false]]);
    const score = scorePaper(exact, threeOfFive);
    assert.equal(score.share, 0.6);
    assert.equal(score.passed, true, "3/5 is exactly 60% and must pass");

    const twoOfFive = new Map([["a", true], ["b", true], ["c", false], ["d", false], ["e", false]]);
    assert.equal(scorePaper(exact, twoOfFive).passed, false);
  });

  it("counts every item, including unanswered ones", () => {
    const score = scorePaper(paper, new Map([["l1", true], ["l2", true], ["l3", true]]));
    assert.equal(score.points, 3);
    assert.equal(score.maxPoints, 9);
    assert.equal(score.passed, false);
  });

  it("fails a paper with nothing answered", () => {
    const score = scorePaper(paper, new Map());
    assert.equal(score.passed, false);
    assert.equal(score.points, 0);
    assert.equal(score.maxPoints, 9);
  });

  it("passes a perfect paper", () => {
    const all = new Map(paper.sections.flatMap((s) => s.items.map((i) => [i.id, true] as const)));
    const score = scorePaper(paper, all);
    assert.equal(score.passed, true);
    assert.equal(score.share, 1);
  });

  it("keeps an absent section out of the strength and weakness call", () => {
    const withoutWriting: ScorablePaper = {
      ...paper,
      sections: paper.sections.filter((section) => section.kind !== "writing"),
    };
    const results = new Map([
      ["l1", true], ["l2", true], ["l3", true], ["l4", true],
      ["r1", false], ["r2", false], ["r3", false], ["r4", false],
    ]);
    const score = scorePaper(withoutWriting, results);
    assert.equal(score.weakest?.kind, "reading");
    assert.equal(score.strongest?.kind, "listening");
    assert.equal(score.points, 4);
    assert.equal(score.maxPoints, 8);
  });

  it("names a section that scored zero rather than falling back to the first", () => {
    const results = new Map([
      ["l1", true], ["l2", true], ["l3", true], ["l4", true],
      ["r1", true], ["r2", true], ["r3", true], ["r4", true],
      ["w1", false],
    ]);
    assert.equal(scorePaper(paper, results).weakest?.kind, "writing");
  });

  it("sends every section to a drill that exists", () => {
    for (const kind of ["listening", "reading", "writing"] as const) {
      const remedy = SECTION_REMEDY[kind];
      assert.ok(remedy.drill.startsWith("/"));
      assert.ok(remedy.label.length > 0);
      assert.ok(remedy.why.length > 0);
    }
  });
});
