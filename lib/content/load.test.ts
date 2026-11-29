import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getUnits, getWords, getWordsForUnit } from "@/lib/content/load";

/**
 * Order is pedagogy here, not cosmetics: the review queue, the unit page and
 * the placement sample all read `getWords`. If the pack is alphabetical, a
 * beginner's first flashcard is 爱 instead of 你好.
 */
describe("syllabus order", () => {
  it("opens band 1 on the greeting, not the dictionary", () => {
    const first = getWords(1).slice(0, 6).map((word) => word.hanzi);
    assert.deepEqual(first, ["你好", "我", "你", "您", "是", "不"]);
  });

  it("keeps a unit's words in the order the unit teaches them", () => {
    for (const unit of getUnits()) {
      const words = getWordsForUnit(unit.id);
      assert.deepEqual(
        words.map((word) => word.id),
        unit.wordIds,
        `${unit.id} must list its words in teaching order`,
      );
    }
  });

  it("assigns every word to exactly one unit in its own band", () => {
    for (const band of [1, 2] as const) {
      const fromUnits = getUnits(band).flatMap((unit) => unit.wordIds);
      const fromWords = getWords(band).map((word) => word.id);
      assert.equal(fromUnits.length, fromWords.length, `band ${band} word count`);
      assert.equal(new Set(fromUnits).size, fromUnits.length, `band ${band} duplicates`);
      assert.deepEqual([...fromUnits].sort(), [...fromWords].sort(), `band ${band} coverage`);
    }
  });
});
