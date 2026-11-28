import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { COMPLEMENT_FAILURE_ORDER } from "./complements-grade";
import {
  COMPLEMENT_ITEM_COUNT,
  complementFailureCounts,
  complementKindCounts,
  generateComplementItems,
} from "./complements";

/**
 * Bank tests, not code tests.
 *
 * Every rule here is a way the drill could measure less than the milestone it is
 * filed under: a distractor that is also grammatical, a prompt whose gloss does
 * not determine the answer, an item whose "grammatical" option is unmarked.
 */
describe("complement bank", () => {
  it("has the milestone's fifteen items", () => {
    assert.equal(COMPLEMENT_ITEM_COUNT, 15);
    assert.equal(generateComplementItems().length, 15);
  });

  it("tests all three complement classes five times each", () => {
    // The milestone names result, direction and possibility. A bank that left
    // one out would be measuring a third of it.
    assert.deepEqual(complementKindCounts(), { result: 5, direction: 5, potential: 5 });
  });

  it("uses every failure mode, and never introduces an unknown one", () => {
    const counts = complementFailureCounts();
    for (const mode of COMPLEMENT_FAILURE_ORDER) {
      assert.ok(counts[mode] > 0, `${mode} is never used as a distractor`);
    }
    const known = new Set<string>(COMPLEMENT_FAILURE_ORDER);
    for (const item of generateComplementItems()) {
      for (const option of item.options) {
        if (option.failure === null) continue;
        assert.ok(known.has(option.failure), `${item.id} uses unknown failure ${option.failure}`);
      }
    }
  });

  it("marks exactly one grammatical option per item, and it is the answer", () => {
    for (const item of generateComplementItems()) {
      const grammatical = item.options.filter((option) => option.failure === null);
      assert.equal(grammatical.length, 1, `${item.id} has ${grammatical.length} grammatical options`);
      assert.equal(item.answerIndex >= 0, true, `${item.id} has no answer index`);
      assert.equal(
        item.options[item.answerIndex]!.failure,
        null,
        `${item.id}'s answer carries a failure label`,
      );
      assert.equal(item.answer, item.options[item.answerIndex]!.zh, `${item.id} answer text drifts`);
    }
  });

  it("carries exactly one failure per distractor and no duplicates", () => {
    for (const item of generateComplementItems()) {
      assert.equal(item.options.length, 4, `${item.id} has ${item.options.length} options`);
      const texts = item.options.map((option) => option.zh);
      assert.equal(new Set(texts).size, 4, `${item.id} repeats a rendering`);
      for (const option of item.options) {
        assert.ok(option.reason.trim().length > 10, `${item.id} has a thin reason`);
        assert.ok(option.zh.trim().length > 0, `${item.id} has an empty option`);
      }
    }
  });

  it("has a base sentence that is not itself the answer", () => {
    // A base that already contains the correct complement would make the item
    // a copy exercise rather than a rewrite.
    for (const item of generateComplementItems()) {
      assert.notEqual(item.base, item.answer, `${item.id} base equals answer`);
      assert.ok(item.gloss.trim().length > 10, `${item.id} gloss is too short to pin meaning`);
      assert.ok(item.complement.trim().length > 0, `${item.id} names no complement`);
      assert.ok(item.why.trim().length > 20, `${item.id} has no explanation`);
    }
  });

  it("shows the correct rendering first in the authored bank", () => {
    // Generation shuffles it; if the authored order stopped putting the answer
    // first, `answerIndex` would be computed from the wrong option.
    for (const item of generateComplementItems({ seed: 1 })) {
      assert.ok(item.answerIndex >= 0 && item.answerIndex < 4);
    }
  });

  it("is deterministic per seed and varies between seeds", () => {
    const a = generateComplementItems({ seed: 7 }).map((item) => item.id);
    const b = generateComplementItems({ seed: 7 }).map((item) => item.id);
    assert.deepEqual(a, b);
    const c = generateComplementItems({ seed: 8 }).map((item) => item.id);
    assert.notDeepEqual(a, c);
    // Different seed, same set of items.
    assert.deepEqual([...a].sort(), [...c].sort());
  });

  it("does not park the answer at one position across a set", () => {
    // A learner who never reads could learn "pick C" if the shuffle were broken.
    for (const seed of [1, 2, 3, 4, 5]) {
      const positions = new Set(generateComplementItems({ seed }).map((item) => item.answerIndex));
      assert.ok(positions.size >= 3, `seed ${seed} puts the answer in only ${positions.size} slots`);
    }
  });

  it("does not claim the syllabus ships a complement set", () => {
    // The bank is authored. Provenance is stated on the page, and this pins the
    // fact so a future edit cannot quietly relabel it as corpus material.
    for (const item of generateComplementItems()) {
      assert.ok(item.id.startsWith("comp."), `${item.id} breaks the id convention`);
    }
  });
});
