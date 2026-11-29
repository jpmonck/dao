import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { usesOnlyMetVocabulary } from "@/lib/audio/build-lesson";
import { getUnit, getWordsForUnit, getWordsTaughtBefore } from "@/lib/content/load";
import { acceptsFor, buildSpeakingPlan, MAX_EXCHANGES, metCharactersForUnits } from "./plan";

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
