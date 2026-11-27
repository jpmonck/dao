import assert from "node:assert/strict";
import test from "node:test";

import {
  describeResult,
  describeToneMiss,
  pickPracticeWords,
  shapeOf,
  splitContour,
  verdictLabel,
} from "./coach";

/** Build a contour from a list of waypoints, linearly interpolated. */
function ramp(points: number[], length = 24): number[] {
  const values: number[] = [];
  for (let index = 0; index < length; index += 1) {
    const at = (index / (length - 1)) * (points.length - 1);
    const low = Math.floor(at);
    const high = Math.min(points.length - 1, low + 1);
    const fraction = at - low;
    values.push(points[low]! * (1 - fraction) + points[high]! * fraction);
  }
  return values;
}

test("shapeOf measures direction, range and dip", () => {
  const rising = shapeOf(ramp([0, 1, 2, 3]));
  assert.ok(rising.direction > 2);
  assert.ok(rising.range > 2);
  assert.equal(rising.hasDip, false);

  const dipping = shapeOf(ramp([2, 0, 1]));
  assert.equal(dipping.hasDip, true);
  assert.ok(dipping.low < dipping.start);
  assert.ok(dipping.low < dipping.end);

  const level = shapeOf(ramp([1, 1, 1, 1]));
  assert.ok(Math.abs(level.direction) < 0.2);
  assert.ok(level.range < 0.2);

  assert.equal(shapeOf([]).points, 0);
  assert.equal(shapeOf([Number.NaN]).points, 0);
});

test("first tone criticism appears only when the pitch actually moved", () => {
  assert.equal(describeToneMiss(ramp([2, 2, 2, 2]), 1), null);
  const wandering = describeToneMiss(ramp([0, 3, 0, 3]), 1);
  assert.ok(wandering);
  assert.match(wandering, /level/);
});

test("second tone criticism names the missing rise", () => {
  const falling = describeToneMiss(ramp([2, 1, 0]), 2);
  assert.ok(falling);
  assert.match(falling, /rise/);

  const rising = describeToneMiss(ramp([0, 1, 2.5]), 2);
  assert.equal(rising, null);
});

test("third tone distinguishes 'no dip' from 'dipped but did not return'", () => {
  const noDip = describeToneMiss(ramp([2, 2, 2]), 3);
  assert.ok(noDip);
  assert.match(noDip, /dip|low/);

  const stuckLow = describeToneMiss(ramp([2, 0, 0]), 3);
  assert.ok(stuckLow);
  assert.match(stuckLow, /come back up|lowest point/);

  const goodDip = describeToneMiss(ramp([2, 0, 1]), 3);
  assert.equal(goodDip, null);
});

test("fourth tone criticism names the missing fall", () => {
  const level = describeToneMiss(ramp([2.5, 2.5, 2.5]), 4);
  assert.ok(level);
  assert.match(level, /fall/);

  const falling = describeToneMiss(ramp([3, 1, -1]), 4);
  assert.equal(falling, null);
});

test("neutral tone criticism fires on too much movement", () => {
  const big = describeToneMiss(ramp([0, 3, 0]), 0);
  assert.ok(big);
  assert.match(big, /light|faster/);
  assert.equal(describeToneMiss(ramp([0.2, 0.3, 0.2]), 0), null);
});

test("a contour too short to measure produces no claim", () => {
  assert.equal(describeToneMiss([1], 3), null);
  assert.equal(describeToneMiss([], 1), null);
});

test("splitContour covers the whole contour and respects syllable count", () => {
  const contour = Array.from({ length: 30 }, (_, index) => index);
  const two = splitContour(contour, 2);
  assert.equal(two.length, 2);
  assert.equal(two.flat().length, contour.length);
  assert.equal(two[0]?.[0], 0);
  assert.equal(two[1]?.at(-1), 29);

  assert.deepEqual(splitContour([], 3), []);
  assert.deepEqual(splitContour([1, 2], 0), []);

  const moreThanPoints = splitContour([1, 2], 4);
  assert.equal(moreThanPoints.length, 4);
  assert.ok(moreThanPoints.every((slice) => slice.length >= 1));
});

test("the result summary distinguishes perfect, close and off", () => {
  assert.match(describeResult(95, ["match", "match"]), /Every tone/);
  assert.match(describeResult(70, ["match", "close"]), /drifted/);
  assert.match(describeResult(30, ["wrong", "wrong"]), /not matching/);
  assert.match(describeResult(0, []), /Not enough voiced pitch/);
  assert.equal(verdictLabel("match"), "on target");
  assert.equal(verdictLabel("close"), "close");
});

test("practice words are real, one or two syllables, and deterministic", () => {
  const words = [
    { hanzi: "水", pinyin: "shuǐ", meanings: ["water"], tones: [3], band: 1 },
    { hanzi: "朋友", pinyin: "péng you", meanings: ["friend"], tones: [2, 0], band: 1 },
    { hanzi: "图书馆", pinyin: "tú shū guǎn", meanings: ["library"], tones: [2, 1, 3], band: 1 },
    { hanzi: "abc", pinyin: "abc", meanings: ["not hanzi"], tones: [1], band: 1 },
    { hanzi: "没有", pinyin: "méi yǒu", meanings: [], tones: [2, 3], band: 2 },
    { hanzi: "好", pinyin: "hǎo", meanings: ["good"], tones: [3], band: 3 },
  ];

  const picked = pickPracticeWords(words, { count: 10 });
  assert.deepEqual(
    picked.map((word) => word.hanzi),
    ["水", "朋友", "好"],
  );

  const bandOne = pickPracticeWords(words, { bands: [1], count: 10 });
  assert.deepEqual(bandOne.map((word) => word.hanzi), ["水", "朋友"]);

  assert.deepEqual(pickPracticeWords(words, { count: 1, seed: 5 }), pickPracticeWords(words, { count: 1, seed: 5 }));
  assert.ok(pickPracticeWords(words, { count: 0 }).length >= 1);
});
