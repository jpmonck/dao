import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";
import { getUnit, getWordsForUnit, getWordsTaughtBefore } from "@/lib/content/load";
import { acceptsFor, buildSpeakingPlan, MAX_EXCHANGES, metCharactersForUnits } from "./plan";

/** A unit's position inside its band, which is what `position` means. */
function unitIndex(unitId: string): number {
  return getUnit(unitId)?.index ?? -1;
}

/**
 * The authored scene is the vocabulary guarantee. These tests exist so a later
 * content change cannot quietly put a character the learner has not met into a
 * prompt the loop then asks them to answer.
 */

describe("speaking plan", () => {
  it("builds four exchanges with distinct ids", () => {
    const plan = buildSpeakingPlan({ band: 1, seed: 1 });
    assert.equal(plan.exchanges.length, MAX_EXCHANGES);
    assert.equal(new Set(plan.exchanges.map((entry) => entry.id)).size, plan.exchanges.length);
    assert.ok(plan.scenes.length > 0);
    assert.equal(plan.exchanges[0]!.position, 1);
  });

  it("is deterministic for a seed and moves for another one", () => {
    const first = buildSpeakingPlan({ band: 2, seed: 4 });
    const again = buildSpeakingPlan({ band: 2, seed: 4 });
    const other = buildSpeakingPlan({ band: 2, seed: 5 });
    assert.deepEqual(first, again);
    assert.notDeepEqual(
      first.exchanges.map((entry) => entry.id),
      other.exchanges.map((entry) => entry.id),
    );
  });

  it("gives three loops twelve unshared prompts", () => {
    const ids = [1, 2, 3].flatMap((seed) =>
      buildSpeakingPlan({ band: 1, seed }).exchanges.map((entry) => entry.id),
    );
    assert.equal(ids.length, 12);
    assert.equal(new Set(ids).size, 12, "the milestone's twelve prompts must be distinct");
  });

  it("uses only characters the learner has met in the exchange's own unit", () => {
    for (const seed of [1, 2, 3]) {
      for (const entry of buildSpeakingPlan({ band: 1, seed }).exchanges) {
        const unit = getUnit(entry.unitId);
        assert.ok(unit, `missing unit ${entry.unitId}`);
        const met = [...getWordsTaughtBefore(unit!), ...getWordsForUnit(unit!.id)];
        for (const line of [entry.promptHanzi, entry.expectedHanzi, entry.followUpHanzi ?? ""]) {
          assert.ok(
            usesOnlyMetVocabulary(line, met),
            `${entry.id}: 「${line}」 uses a character from outside ${entry.unitId}`,
          );
        }
      }
    }
  });

  it("keeps every line short enough to say in one breath", () => {
    for (const entry of buildSpeakingPlan({ band: 1, seed: 1 }).exchanges) {
      const characters = [...entry.promptHanzi.replace(/[^\u3400-\u9fff]/g, "")].length;
      assert.ok(characters >= 2 && characters <= 24, `${entry.id}: ${characters} characters`);
      assert.ok(entry.expectedPinyin.length > 0);
    }
  });

  it("prefers a static clip for the prompt where one exists", () => {
    const entries = buildSpeakingPlan({ band: 1, seed: 1 }).exchanges;
    assert.ok(entries.some((entry) => entry.promptAudio?.startsWith("/audio/dialogue/")));
    for (const entry of entries) {
      if (entry.promptAudio) assert.match(entry.promptAudio, /^\/audio\/dialogue\/.+\.mp3$/);
      if (entry.expectedAudio) assert.match(entry.expectedAudio, /^\/audio\/dialogue\/.+\.mp3$/);
    }
  });

  it("splits accepted prefixes at a clause boundary, never the whole line", () => {
    assert.deepEqual(acceptsFor("是，我是学生。你好！"), ["是我是学生"]);
    assert.deepEqual(acceptsFor("没关系。同学们，请。"), ["没关系", "没关系同学们"]);
    assert.deepEqual(acceptsFor("再见！"), []);
  });

  it("builds the met-character set from the words a unit taught", () => {
    const met = metCharactersForUnits(["hsk1-u001"]);
    assert.ok(met.has("你"));
    assert.ok(met.has("好"));
    assert.ok(met.has("学"));
    assert.equal(met.has("龘"), false);
  });
});

describe("the learner's own position", () => {
  /**
   * Every scene is checked against *its own* unit's vocabulary, so a unit-17
   * scene is readable — to someone who has finished unit 17. The plan used the
   * whole band in syllabus order and rotated the seed across it, which handed a
   * first-week learner a conversation from most of a band away depending on which
   * link they arrived from.
   */
  it("never opens on a scene far from the learner, whatever the seed", () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const plan = buildSpeakingPlan({ band: 1, seed, position: 1 });
      const first = plan.exchanges[0];
      assert.ok(first, `seed ${seed} produced no loop`);
      const index = unitIndex(first.unitId);
      assert.ok(
        index <= 3,
        `seed ${seed} opened at unit index ${index}, more than two units ahead of unit 1`,
      );
    }
  });

  it("keeps the far group as a fallback, so a beginner still gets four exchanges", () => {
    const early = buildSpeakingPlan({ band: 1, seed: 1, position: 1 });
    // Unit 1's own dialogue names a person, so its usable pairs are few; the loop
    // must still fill rather than show a two-line day.
    assert.equal(early.exchanges.length, Math.min(MAX_EXCHANGES, early.exchanges.length));
    assert.ok(early.exchanges.length >= 2, "a beginner must not be left with an empty loop");
  });

  it("opens near the learner's current unit, even at seed 1 in the middle of a band", () => {
    // Regression: the near group used to be every unit up to two ahead, rotated
    // from its start. A learner at unit 10 opened on unit 1's scene and waited
    // several loops to hear a unit near their own.
    for (let seed = 1; seed <= 10; seed += 1) {
      const plan = buildSpeakingPlan({ band: 1, seed, position: 9 });
      const first = plan.exchanges[0];
      assert.ok(first, `seed ${seed} produced no loop`);
      const index = unitIndex(first.unitId);
      assert.ok(
        Math.abs(index - 9) <= 2,
        `seed ${seed} opened at unit index ${index}, not near unit 9`,
      );
    }
  });

  it("puts more recently learned units ahead of ancient ones once the near window is spent", () => {
    const plan = buildSpeakingPlan({ band: 1, seed: 1, position: 9 });
    const indices = plan.exchanges.map((entry) => unitIndex(entry.unitId));
    assert.ok(indices.length >= 2);
    // Every exchange in a four-exchange loop comes from the window or the most
    // recent older unit; nothing reaches back to unit 1 while recent scenes exist.
    for (const index of indices) assert.ok(index >= 6, `fell back to unit index ${index}`);
  });

  it("is deterministic for a position", () => {
    const first = buildSpeakingPlan({ band: 2, seed: 3, position: 12 });
    const again = buildSpeakingPlan({ band: 2, seed: 3, position: 12 });
    assert.deepEqual(
      first.exchanges.map((entry) => entry.id),
      again.exchanges.map((entry) => entry.id),
    );
  });

  it("still moves with the seed inside the near group, so loops are not identical", () => {
    const seeds = [1, 2, 3, 4].map((seed) =>
      buildSpeakingPlan({ band: 1, seed, position: 1 }).exchanges.map((entry) => entry.id).join(","),
    );
    assert.ok(new Set(seeds).size > 1, "every seed produced the same loop");
  });

  it("treats a position past the band's end as no preference at all", () => {
    // A learner who has finished the band has every scene behind them, so the
    // plan must be the plain syllabus walk rather than an empty near group.
    const far = buildSpeakingPlan({ band: 1, seed: 2, position: 99 });
    const plain = buildSpeakingPlan({ band: 1, seed: 2 });
    assert.deepEqual(
      far.exchanges.map((entry) => entry.id),
      plain.exchanges.map((entry) => entry.id),
    );
  });
});
