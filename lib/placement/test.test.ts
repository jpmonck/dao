/**
 * Tests for the seeded HSK placement engine.
 *
 * Run with:
 *   npx tsx --test lib/placement/test.test.ts
 *
 * These tests read the real generated corpus on purpose. The engine must be
 * legal against the data we actually ship, not against a hand-made fixture:
 * every prompt is a real word, every distractor a real gloss, and every
 * placement claim follows from the real item set.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import type { Word } from "../../content/schema";
import {
  buildPlacementTest,
  estimateKnownWords,
  estimatePlacementBand,
  gradePlacement,
  PLACEMENT_DEFAULT_ITEMS,
  type BandAccuracy,
  type PlacementItem,
} from "./test";

// --- the real corpus ----------------------------------------------------------

const GENERATED = path.join(process.cwd(), "content", "generated");

function readJson<T>(name: string): T[] {
  return JSON.parse(fs.readFileSync(path.join(GENERATED, name), "utf8")) as T[];
}

const WORDS = readJson<Word>("words.json");
const WORD_BY_ID = new Map(WORDS.map((word) => [word.id, word]));

const CORPUS_GLOSSES = new Set(
  WORDS.map((word) => (word.meanings[0] ?? "").replace(/\s+/g, " ").trim()).filter(
    (gloss) => gloss.length > 0,
  ),
);

function wrongOption(item: PlacementItem): string {
  const option = item.options.find((entry) => entry.id !== item.answerId);
  assert.ok(option, `${item.id} must have at least one wrong option`);
  return option.id;
}

function responsesFor(
  items: readonly PlacementItem[],
  correct: (item: PlacementItem) => boolean,
) {
  return items.map((item) => ({
    itemId: item.id,
    optionId: correct(item) ? item.answerId : wrongOption(item),
  }));
}

// --- item legality ------------------------------------------------------------

test("items are real corpus words with four unique options and one key", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 11,
  });

  assert.equal(placement.items.length, PLACEMENT_DEFAULT_ITEMS);

  for (const item of placement.items) {
    const word = WORD_BY_ID.get(item.wordId);
    assert.ok(word, `${item.id} must point at a real corpus word`);

    assert.equal(item.hanzi, word.hanzi, "hanzi must come from the corpus");
    assert.ok(item.pinyin.length > 0, "pinyin must be present for the reading aid");
    assert.equal(item.band, word.band, "the item band must be the word band");

    assert.equal(item.options.length, 4, `${item.id} must offer four options`);
    assert.equal(
      new Set(item.options.map((option) => option.gloss)).size,
      4,
      `${item.id} must not repeat a gloss`,
    );

    const correct = item.options.filter((option) => option.id === item.answerId);
    assert.equal(correct.length, 1, `${item.id} must have exactly one answer`);
    assert.equal(
      correct[0].gloss,
      (word.meanings[0] ?? "").replace(/\s+/g, " ").trim(),
      `${item.id} must use meanings[0] as the answer`,
    );

    for (const option of item.options) {
      assert.ok(
        CORPUS_GLOSSES.has(option.gloss),
        `${option.gloss} must be a real corpus gloss`,
      );
      if (option.id === item.answerId) continue;
      assert.ok(
        !word.meanings.some(
          (sense) => sense.replace(/\s+/g, " ").trim() === option.gloss,
        ),
        `${option.gloss} must not be another sense of ${word.hanzi}`,
      );
    }
  }
});

test("distractors come from a nearby band, not the target's own band alone", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 17,
  });

  // The generator prefers same/adjacent bands. This asserts every distractor
  // is a gloss that exists in a band within one step of the prompt, which is
  // what makes the options plausible rather than random.
  const glossBand = new Map<string, Set<number>>();
  for (const word of WORDS) {
    const gloss = (word.meanings[0] ?? "").replace(/\s+/g, " ").trim();
    if (!gloss) continue;
    const set = glossBand.get(gloss) ?? new Set<number>();
    set.add(word.band);
    glossBand.set(gloss, set);
  }

  for (const item of placement.items) {
    for (const option of item.options) {
      if (option.id === item.answerId) continue;
      const bands = glossBand.get(option.gloss);
      assert.ok(bands, `${option.gloss} must exist in the corpus`);
      assert.ok(
        [...bands].some((band) => Math.abs(band - item.band) <= 1),
        `${option.gloss} must occur within one band of ${item.band}`,
      );
    }
  }
});

// --- determinism --------------------------------------------------------------

test("the same seed is identical and a different seed changes the item set", () => {
  const options = { startBand: 2 as const, maxItems: 20 };
  const first = buildPlacementTest({ ...options, seed: 42 });
  const again = buildPlacementTest({ ...options, seed: 42 });
  const other = buildPlacementTest({ ...options, seed: 43 });

  assert.deepEqual(first, again, "the same seed must reproduce the test exactly");
  assert.notDeepEqual(
    first.items.map((item) => item.id),
    other.items.map((item) => item.id),
    "a different seed must draw a different set of words",
  );
});

test("no word appears twice in one test", () => {
  const placement = buildPlacementTest({
    startBand: 3,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 23,
  });

  const ids = placement.items.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, "item ids must be unique");
  assert.equal(
    new Set(placement.items.map((item) => item.wordId)).size,
    ids.length,
    "word ids must be unique",
  );
  assert.equal(
    new Set(placement.items.map((item) => item.hanzi)).size,
    ids.length,
    "hanzi must be unique so a prompt cannot repeat",
  );
});

// --- placement rules ----------------------------------------------------------

test("all band 3 items correct places the learner at band 3 or higher", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: 20,
    seed: 5,
  });
  const band3 = placement.items.filter((item) => item.band === 3);
  assert.ok(band3.length >= 3, "the real corpus must supply band 3 items");

  const result = gradePlacement(
    placement,
    band3.map((item) => ({ itemId: item.id, optionId: item.answerId })),
  );

  assert.equal(result.answered, band3.length);
  assert.equal(result.correct, band3.length);
  assert.ok(
    result.estimatedBand >= 3,
    `expected at least HSK 3, got ${result.estimatedBand}`,
  );
  assert.equal(result.recommendedUnitId.startsWith("hsk3-"), true);
});

test("all wrong answers return band 1 with low confidence", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: 20,
    seed: 5,
  });
  const result = gradePlacement(
    placement,
    responsesFor(placement.items, () => false),
  );

  assert.equal(result.correct, 0);
  assert.equal(result.answered, placement.items.length);
  assert.equal(result.estimatedBand, 1);
  assert.equal(result.confidence, "low");
  assert.equal(result.recommendedUnitId, "hsk1-u001");
});

test("right in bands 1-2, wrong from band 3 on is placed at band 2", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: 20,
    seed: 5,
  });
  const result = gradePlacement(
    placement,
    responsesFor(placement.items, (item) => item.band <= 2),
  );

  const expectedCorrect = placement.items.filter((item) => item.band <= 2).length;
  assert.equal(result.correct, expectedCorrect);
  assert.equal(result.estimatedBand, 2);
  assert.equal(result.recommendedUnitId, "hsk2-u001");
});

test("zero responses returns band 1, low confidence and the first HSK 1 unit", () => {
  const placement = buildPlacementTest({
    startBand: 4,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 9,
  });
  const firstUnit = placement.startUnits.find((unit) => unit.band === 1);
  assert.ok(firstUnit, "the builder must ship a start unit for every band");

  const result = gradePlacement(placement, []);

  assert.equal(result.answered, 0);
  assert.equal(result.correct, 0);
  assert.equal(result.overallAccuracy, 0);
  assert.equal(result.estimatedBand, 1);
  assert.equal(result.confidence, "low");
  assert.equal(result.recommendedUnitId, firstUnit.unitId);
  assert.equal(result.recommendedUnitTitle, firstUnit.title);
  assert.equal(result.recommendedUnitId, "hsk1-u001");

  assert.doesNotThrow(() => gradePlacement(placement, []));
  assert.doesNotThrow(() =>
    gradePlacement(placement, null as unknown as undefined),
  );
});

test("responses for unknown item ids are ignored", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 31,
  });
  const real = responsesFor(placement.items, (item) => item.band <= 2);
  const clean = gradePlacement(placement, real);
  const polluted = gradePlacement(placement, [
    ...real,
    { itemId: "pl-w99999", optionId: "pl-w99999:o0" },
    { itemId: "not-an-item", optionId: "nope" },
  ]);

  assert.equal(polluted.answered, clean.answered);
  assert.equal(polluted.correct, clean.correct);
  assert.equal(polluted.estimatedBand, clean.estimatedBand);
  assert.deepEqual(polluted.perBand, clean.perBand);
});

test("a duplicate answer for one item does not count twice", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 37,
  });
  const item = placement.items[0];
  const result = gradePlacement(placement, [
    { itemId: item.id, optionId: item.answerId },
    { itemId: item.id, optionId: wrongOption(item) },
  ]);

  assert.equal(result.answered, 1);
  assert.equal(result.correct, 1);
});

test("estimated known words never falls as more answers become correct", () => {
  const placement = buildPlacementTest({
    startBand: 1,
    maxItems: PLACEMENT_DEFAULT_ITEMS,
    seed: 9,
  });

  let previous = -1;
  for (let count = 0; count <= placement.items.length; count += 1) {
    const result = gradePlacement(
      placement,
      placement.items
        .slice(0, count)
        .map((item) => ({ itemId: item.id, optionId: item.answerId })),
    );
    assert.ok(
      result.estimatedKnownWords >= previous,
      `estimate fell from ${previous} to ${result.estimatedKnownWords} after ${count} correct answers`,
    );
    previous = result.estimatedKnownWords;
  }

  const allWrong = gradePlacement(
    placement,
    responsesFor(placement.items, () => false),
  );
  const allRight = gradePlacement(
    placement,
    responsesFor(placement.items, () => true),
  );
  assert.ok(
    allRight.estimatedKnownWords > allWrong.estimatedKnownWords,
    "a fully correct test must know more words than a fully wrong one",
  );
  assert.equal(allRight.estimatedBand, 3);
});

// --- thresholds as a pure function -------------------------------------------

function row(band: number, answered: number, correct: number): BandAccuracy {
  return {
    band: band as BandAccuracy["band"],
    total: answered,
    answered,
    correct,
    accuracy: answered > 0 ? correct / answered : 0,
  };
}

test("50% on band 3 is not credited as HSK 5 vocabulary", () => {
  // Half of a four-item band 3 sample is only 33% above chance, and band 3 is
  // two bands above the demonstrated floor, so it earns no known-word credit.
  const estimate = estimateKnownWords([row(1, 4, 2), row(3, 4, 2)], 1);
  assert.ok(
    estimate < 500,
    `50% on band 3 must stay below the HSK 3 band size, got ${estimate}`,
  );

  // The band immediately above the estimate gets a quarter credit, not full.
  const ceiling = estimateKnownWords([row(2, 4, 4), row(3, 4, 4)], 2);
  assert.equal(ceiling, 200 + 125);
});

test("estimatePlacementBand applies the 70% and 50% rules literally", () => {
  assert.equal(estimatePlacementBand([]), 1, "no data is the HSK 1 floor");

  assert.equal(
    estimatePlacementBand([row(1, 4, 4), row(2, 4, 4), row(3, 4, 1)]),
    2,
    "a band below 50% stops the ladder",
  );

  assert.equal(
    estimatePlacementBand([row(1, 4, 4), row(2, 4, 2), row(3, 4, 4)]),
    3,
    "60% is not demonstrated, but it is not a failure, so band 3 can still count",
  );

  assert.equal(
    estimatePlacementBand([row(1, 4, 3)]),
    1,
    "75% demonstrates band 1; there is nothing lower to fall back to",
  );

  assert.equal(
    estimatePlacementBand([row(1, 4, 2)]),
    1,
    "50% is not a demonstration; the floor is still HSK 1",
  );

  assert.equal(
    estimatePlacementBand([
      { band: 2, total: 4, answered: 0, correct: 0, accuracy: 0 },
      row(3, 4, 4),
    ]),
    3,
    "unanswered bands are ignored rather than treated as failures",
  );
});

test("the builder clamps the item count and normalises the seed", () => {
  const tooMany = buildPlacementTest({
    startBand: 1,
    maxItems: 999,
    seed: 1,
  });
  assert.ok(tooMany.items.length <= 40);

  const negative = buildPlacementTest({
    startBand: 1,
    maxItems: 10,
    seed: -1,
  });
  assert.equal(negative.seed, 4294967295);
  assert.ok(negative.items.length > 0);

  const nonsense = buildPlacementTest({
    startBand: 1,
    maxItems: Number.NaN,
    seed: 2,
  });
  assert.ok(nonsense.items.length > 0);
});
