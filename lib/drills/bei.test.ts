import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { BEI_ITEM_COUNT, generateBeiItems } from "./bei";
import { BEI_FAILURE_ORDER, BEI_POINT, gradeBeiAnswer } from "./bei-grade";

/**
 * Bank invariants, not learner evidence.
 *
 * These tests can prove that every item has one answer key and that every
 * distractor is labelled; they cannot prove that a distractor is a mistake a
 * real learner would make, or that the one-line reason is a good explanation.
 * That judgment stays with review.
 */

interface OfficialPoint {
  id: string;
  examples: Array<{ zh: string }>;
}

const official = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "content", "generated", "grammar.json"), "utf8"),
) as OfficialPoint[];
const pointById = new Map(official.map((point) => [point.id, point]));

const items = generateBeiItems({ seed: 7 });

test("the bank is the milestone's fifteen, not a sample", () => {
  assert.ok(BEI_ITEM_COUNT >= 15, "grammar.bei asks for 15 sentences");
  assert.equal(items.length, BEI_ITEM_COUNT);
});

test("item ids are unique and safe as practice-log exercise ids", () => {
  const ids = items.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[\p{L}\p{N}.:_-]+$/u);
});

test("exactly one option per item is grammatical, and it is the answer", () => {
  for (const item of items) {
    assert.equal(item.options.length, 4, `${item.id} should offer four renderings`);
    const grammatical = item.options.filter((option) => option.failure === null);
    assert.equal(grammatical.length, 1, `${item.id} has ${grammatical.length} correct options`);
    assert.equal(item.options[item.answerIndex]?.failure, null, `${item.id} answerIndex is wrong`);
    assert.equal(item.answer, grammatical[0]?.zh, `${item.id} answer does not match its option`);
    assert.ok(item.answer.length > 0, `${item.id} has no answer`);
  }
});

test("no item repeats one of its own options", () => {
  for (const item of items) {
    const seen = new Set(item.options.map((option) => option.zh));
    assert.equal(seen.size, item.options.length, `${item.id} repeats a rendering`);
  }
});

test("seeded generation is deterministic, and a different seed changes the order", () => {
  assert.deepEqual(generateBeiItems({ seed: 11 }), generateBeiItems({ seed: 11 }));
  assert.notDeepEqual(
    generateBeiItems({ seed: 11 }).map((item) => item.id),
    generateBeiItems({ seed: 12 }).map((item) => item.id),
  );
});

test("every failure mode in the taxonomy is exercised", () => {
  const seen = new Set<string>();
  for (const item of items) {
    for (const option of item.options) {
      if (option.failure) seen.add(option.failure);
    }
  }
  for (const mode of BEI_FAILURE_ORDER) {
    assert.ok(seen.has(mode), `no distractor exercises ${mode}`);
  }
  assert.equal(seen.size, BEI_FAILURE_ORDER.length, "an unknown failure mode leaked in");
});

test("corpus items point at real official examples", () => {
  const corpus = items.filter((item) => item.source === "corpus");
  const authored = items.filter((item) => item.source === "authored");
  assert.ok(corpus.length >= 8, "most prompts should be grounded in the corpus");
  assert.ok(authored.length >= 1, "some failure modes need authored sentences");

  for (const item of items) {
    if (item.source === "authored") {
      assert.equal(item.sourcePointId, null, `${item.id} is authored but names a point`);
      assert.equal(item.sourceExampleIndex, null);
      continue;
    }

    assert.ok(item.sourcePointId, `${item.id} has no source point`);
    const point = pointById.get(item.sourcePointId);
    assert.ok(point, `${item.id} names a point that is not in grammar.json`);
    const example = point.examples[item.sourceExampleIndex ?? -1];
    assert.ok(example, `${item.id} names an example that does not exist`);

    if (item.id === "bei.04") {
      // The official sentence uses 将 rather than 把; the drill's rendering is
      // the same instruction in the colloquial marker.
      assert.match(example.zh, /将/, "bei.04's official source should use 将");
    } else {
      // Everything else's grammatical option is the official sentence itself.
      assert.equal(example.zh, item.answer, `${item.id} is not the official sentence`);
    }
  }
});

test("grading follows the answer key and never throws on a bad index", () => {
  assert.equal(BEI_POINT, "bei.transform");

  for (const item of items) {
    const right = gradeBeiAnswer(item, item.answerIndex);
    assert.equal(right.correct, true, `${item.id} rejected its own answer`);
    assert.equal(right.failure, null);
    assert.equal(right.expected, item.answer);

    const wrongIndex = item.options.findIndex((option) => option.failure !== null);
    assert.ok(wrongIndex >= 0);
    const wrong = gradeBeiAnswer(item, wrongIndex);
    assert.equal(wrong.correct, false, `${item.id} accepted a distractor`);
    assert.notEqual(wrong.failure, null);
    assert.ok(wrong.feedback.length > 0);
  }

  const empty = gradeBeiAnswer(items[0], null);
  assert.equal(empty.verdict, "empty");
  assert.equal(empty.correct, false);

  assert.doesNotThrow(() => gradeBeiAnswer(items[0], 99));
  assert.doesNotThrow(() => gradeBeiAnswer(items[0], 1.5));
});
