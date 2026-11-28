import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { sandhiItems, sandhiMissing, sandhiComplete, sandhiItem } from "./sandhi";
import { formatTones, gradeSandhi, toneDistance, SANDHI_ITEMS } from "./sandhi-grade";

/**
 * Tests for the connected-speech set.
 *
 * The dangerous failure is a question whose answer key is wrong: an option list
 * with no correct answer, a phrase with a sandhi environment the audio will
 * resolve differently from the key, or an audio link that 404s.
 */
describe("connected-speech phrases", () => {
  it("has the full set, with no phrase dropped", () => {
    assert.deepEqual(sandhiMissing(), []);
    assert.equal(sandhiItems().length, SANDHI_ITEMS);
    assert.equal(sandhiComplete(), true);
  });

  it("gives every phrase eight syllables and eight tones, in range", () => {
    for (const item of sandhiItems()) {
      assert.equal(item.syllables.length, 8, `${item.id} syllables`);
      assert.equal(item.tones.length, 8, `${item.id} tones`);
      for (const tone of item.tones) {
        assert.ok([0, 1, 2, 3, 4].includes(tone), `${item.id} has tone ${tone}`);
      }
      assert.equal(item.hanzi.length, 8, `${item.id} hanzi count`);
    }
  });

  it("points at audio that exists on disk", () => {
    for (const item of sandhiItems()) {
      const file = path.join(process.cwd(), "public", item.audio.replace(/^\//, ""));
      assert.ok(fs.existsSync(file), `${item.id} audio missing at ${item.audio}`);
      assert.ok(fs.statSync(file).size > 1000, `${item.id} audio is a stub`);
    }
  });

  it("avoids the sandhi environments its answer key cannot verify", () => {
    // The page promises no 一, no 不, no 3+3 adjacency. If a phrase broke this,
    // the recorded audio would resolve the sandhi while the key would not, and
    // the item would mark a correct ear wrong.
    for (const item of sandhiItems()) {
      assert.equal(item.hanzi.includes("一"), false, `${item.id} contains 一`);
      assert.equal(item.hanzi.includes("不"), false, `${item.id} contains 不`);
      for (let index = 0; index < item.tones.length - 1; index += 1) {
        assert.equal(
          item.tones[index] === 3 && item.tones[index + 1] === 3,
          false,
          `${item.id} has 3+3 at ${index}`,
        );
      }
    }
  });

  it("includes neutral tones, so reduction is actually in the set", () => {
    const neutral = sandhiItems().filter((item) => item.tones.includes(0));
    assert.ok(neutral.length >= 4, `only ${neutral.length} phrases carry a neutral tone`);
  });

  it("offers four sequences, one of them the truth, all distinct", () => {
    for (const item of sandhiItems()) {
      assert.equal(item.options.length, 4, `${item.id} options`);
      const keys = new Set(item.options.map((option) => option.join("")));
      assert.equal(keys.size, 4, `${item.id} repeats an option`);
      assert.equal(item.options[item.answerIndex]!.join(""), item.tones.join(""), `${item.id} key`);
    }
  });

  it("keeps every distractor exactly one syllable away", () => {
    // Wider distractors give the answer away by elimination; this is the property
    // that makes the drill hear all eight syllables or fail.
    for (const item of sandhiItems()) {
      item.options.forEach((option, index) => {
        if (index === item.answerIndex) return;
        assert.equal(toneDistance(option, item.tones), 1, `${item.id} option ${index}`);
      });
    }
  });

  it("balances the answer across positions exactly", () => {
    // A plain shuffle put seven of twelve answers first, and clicking the first
    // option scored 58% without any listening. Three per slot makes a fixed
    // click exactly one in four.
    const counts = [0, 0, 0, 0];
    for (const item of sandhiItems()) counts[item.answerIndex] += 1;
    assert.deepEqual(counts, [3, 3, 3, 3]);
  });

  it("resolves by id and refuses an unknown one", () => {
    assert.equal(sandhiItem("cs-01")?.id, "cs-01");
    assert.equal(sandhiItem("cs-99"), null);
  });
});

describe("connected-speech grading", () => {
  it("marks the exact sequence right and reports the distance otherwise", () => {
    const item = {
      tones: [1, 2, 3, 4],
      options: [
        [1, 2, 3, 4],
        [1, 2, 3, 3],
        [4, 2, 3, 4],
      ],
      answerIndex: 0,
    };
    assert.equal(gradeSandhi(item, 0).correct, true);
    const miss = gradeSandhi(item, 1);
    assert.equal(miss.correct, false);
    assert.equal(miss.distance, 1);
    assert.equal(miss.expected, "1 · 2 · 3 · 4");
    const far = gradeSandhi(item, 2);
    assert.equal(far.distance, 1); // only the first syllable differs
  });

  it("treats a missing answer as empty, not wrong-by-one", () => {
    const item = { tones: [1, 1], options: [[1, 1], [1, 2]], answerIndex: 0 };
    const empty = gradeSandhi(item, null);
    assert.equal(empty.verdict, "empty");
    assert.equal(empty.distance, null);
    assert.equal(gradeSandhi(item, 99).verdict, "empty");
  });

  it("formats a sequence with separators", () => {
    assert.equal(formatTones([1, 2, 0, 4]), "1 · 2 · 0 · 4");
  });
});
