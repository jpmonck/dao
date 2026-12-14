import assert from "node:assert/strict";
import { describe, it } from "node:test";

import grammar from "@/content/generated/grammar.json";
import units from "@/content/generated/units.json";
import words from "@/content/generated/words.json";
import { readableExample, taughtByTitle } from "@/lib/content/grammar-readiness";
import type { GrammarPoint, Unit, Word } from "@/content/schema";

/**
 * A grammar point is "readable" at the unit that teaches it when at least one
 * of its examples uses nothing but vocabulary that unit has already met.
 *
 * This calls the same function the unit page calls, so the number below is what a
 * learner actually sees: a beginner in unit 1 should never open a grammar card
 * and be told the only sentence illustrating the pattern uses words from unit 12.
 *
 * The predicate allows the characters in the point's own heading, because those
 * are the characters it is teaching (see `lib/content/grammar-readiness.ts`). It
 * allows nothing else.
 *
 * The counts are a ratchet. Raise them when material improves; never lower them
 * to make an unrelated change pass — rewrite the example instead.
 */
const FLOOR: Record<number, number> = {
  1: 70,
  2: 78,
  3: 96,
  4: 95,
  5: 70,
  6: 50,
  7: 134,
};

// Every one of the 593 points now has at least one example readable at the
// unit that introduces it.
const TOTAL_FLOOR = 593;

const points = grammar as unknown as GrammarPoint[];
const allUnits = (units as unknown as Unit[])
  .slice()
  .sort((left, right) => left.band - right.band || left.index - right.index);
const byWordId = new Map((words as unknown as Word[]).map((word) => [word.id, word]));

function measure() {
  const perBand = new Map<number, { readable: number; points: number }>();
  const seen: Word[] = [];
  const reported = new Set<string>();

  for (const unit of allUnits) {
    for (const id of unit.wordIds) {
      const word = byWordId.get(id);
      if (word) seen.push(word);
    }

    const tally = perBand.get(unit.band) ?? { readable: 0, points: 0 };
    perBand.set(unit.band, tally);

    for (const id of unit.grammarIds) {
      if (reported.has(id)) continue;
      const point = points.find((candidate) => candidate.id === id);
      if (!point) continue;
      reported.add(id);
      tally.points += 1;
      if (readableExample(point, seen)) tally.readable += 1;
    }
  }

  return perBand;
}

describe("grammar examples are readable where they are taught", () => {
  const perBand = measure();

  for (const band of [1, 2, 3, 4, 5, 6, 7] as const) {
    it(`band ${band} keeps at least ${FLOOR[band]} readable points`, () => {
      const tally = perBand.get(band);
      assert.ok(tally, `band ${band} has no units`);
      assert.ok(
        tally.readable >= FLOOR[band],
        `band ${band} dropped to ${tally.readable}/${tally.points} readable grammar points (floor ${FLOOR[band]})`,
      );
    });
  }

  it(`keeps ${TOTAL_FLOOR} readable points overall`, () => {
    let readable = 0;
    for (const tally of perBand.values()) readable += tally.readable;
    assert.ok(readable >= TOTAL_FLOOR, `readable grammar points dropped to ${readable} (floor ${TOTAL_FLOOR})`);
  });

  it("every point teaches somewhere", () => {
    const taught = new Set<string>();
    for (const unit of allUnits) for (const id of unit.grammarIds) taught.add(id);
    const missing = points.filter((point) => !taught.has(point.id)).map((point) => point.id);
    assert.deepEqual(missing, [], `grammar points with no unit: ${missing.join(", ")}`);
  });
});

describe("examples written for this course", () => {
  const authored = points.filter((point) => point.examples.some((example) => example.source === "authored"));

  it("exist", () => {
    assert.ok(authored.length > 0);
  });

  it("are glossed, so the learner is never left with a Chinese-only sentence", () => {
    for (const point of authored) {
      for (const example of point.examples) {
        if (example.source !== "authored") continue;
        assert.ok(example.en && example.en.trim().length > 0, `${point.id}: ${example.zh} has no English`);
      }
    }
  });

  it("are not a copy of an official sentence", () => {
    for (const point of authored) {
      const seen = new Map<string, string>();
      for (const example of point.examples) {
        const key = example.zh.replace(/[，。！？、；：\s]/g, "");
        const previous = seen.get(key);
        assert.equal(previous, undefined, `${point.id}: ${example.zh} is listed twice (${previous})`);
        seen.set(key, example.source ?? "syllabus");
      }
    }
  });

  it("leave the official sentences in place", () => {
    for (const point of authored) {
      assert.ok(
        point.examples.some((example) => example.source !== "authored"),
        `${point.id} replaced its official examples instead of adding to them`,
      );
    }
  });
});

describe("the reading rule itself", () => {
  it("counts only hanzi in a heading", () => {
    assert.deepEqual(taughtByTitle({ title: "比" }), ["比"]);
    assert.deepEqual(taughtByTitle({ title: "从1" }), ["从"]);
    assert.deepEqual(taughtByTitle({ title: "" }), []);
  });

  it("accepts a sentence whose only new character is the one the heading names", () => {
    // The case the allowance exists for: 比 is the point being taught, not new
    // vocabulary, and it is on screen in the heading directly above the example.
    const met: Word[] = [];
    for (const unit of allUnits) {
      for (const id of unit.wordIds) {
        const word = byWordId.get(id);
        if (word) met.push(word);
      }
      if (unit.id === "hsk2-u007") break;
    }
    const point = { title: "比", examples: [{ zh: "今天比昨天热。", en: null }] } as unknown as GrammarPoint;
    assert.ok(readableExample(point, met));
  });

  it("still refuses a sentence that needs a word from a later unit", () => {
    // 篮球 is taught at unit 5. At unit 4 it is not readable, whatever the
    // heading says. If this ever passes, the allowance has been widened.
    const met: Word[] = [];
    for (const unit of allUnits) {
      for (const id of unit.wordIds) {
        const word = byWordId.get(id);
        if (word) met.push(word);
      }
      if (unit.id === "hsk2-u004") break;
    }
    const point = { title: "多、好、最", examples: [{ zh: "我最喜欢打篮球。", en: null }] } as unknown as GrammarPoint;
    assert.equal(readableExample(point, met), null);
  });

  it("does not excuse the meta-language in the pattern field", () => {
    // A pattern that says 名词 must not make an example containing 名词 read as
    // taught: the pattern describes the structure, it is not vocabulary.
    assert.deepEqual(taughtByTitle({ title: "了" }), ["了"]);
    assert.ok(!taughtByTitle({ title: "了" }).includes("名"));
  });
});
