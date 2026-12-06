import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { applyRegister, classifySemitones, expectedShape, matchesTone, quartetScore, shapeMatchesTone } from "./tone-shape";

/**
 * Synthetic contours, because the classifier decides every number measured on
 * the corpus. If it cannot read a textbook contour it was shown on purpose,
 * its verdicts on six thousand real clips mean nothing.
 */
const STEPS = 30;

function contour(fn: (t: number) => number, steps = STEPS): number[] {
  return Array.from({ length: steps }, (_, i) => fn(i / (steps - 1)));
}

describe("classifySemitones", () => {
  it("reads a level tone as level", () => {
    assert.equal(classifySemitones(contour(() => 0)).shape, "level");
    assert.equal(classifySemitones(contour((t) => 0.4 * t)).shape, "level");
  });

  it("reads a rising tone as rise", () => {
    assert.equal(classifySemitones(contour((t) => 5 * t)).shape, "rise");
  });

  it("reads a falling tone as fall", () => {
    assert.equal(classifySemitones(contour((t) => -5 * t)).shape, "fall");
  });

  it("reads a dipping tone as dip", () => {
    // Down to −5 and back up: the shape a third tone is supposed to teach.
    const dip = contour((t) => (t < 0.6 ? -8.3 * t : -5 + 5 * ((t - 0.6) / 0.4)));
    assert.equal(classifySemitones(dip).shape, "dip");
  });

  it("separates a half-third tone from a full one", () => {
    // The shipped corpus's failure mode: falls to low, never comes back. It is
    // indistinguishable from a fourth tone, which is exactly the confusion the
    // drill showed, so it must NOT read as a dip.
    const halfThird = contour((t) => (t < 0.5 ? -6 * t : -3 - 1.5 * (t - 0.5)));
    assert.equal(classifySemitones(halfThird).shape, "fall");
  });

  it("refuses a contour with too little voiced audio", () => {
    assert.equal(classifySemitones([0, 1, 2]).shape, "unclear");
  });

  it("survives one wild frame without changing its verdict", () => {
    const rising = contour((t) => 5 * t);
    rising[12] = 40; // an octave error in the middle
    assert.equal(classifySemitones(rising).shape, "rise");
  });

  it("reports the numbers it judged on", () => {
    // A third-in to third-in rise understates the ramp by design: about 2.6 of
    // the 5 semitones end to end. See `ShapeReading.rise`.
    const reading = classifySemitones(contour((t) => 5 * t));
    assert.ok(reading.rise > 2, `rise was ${reading.rise}`);
    assert.ok(reading.rise < 3.5, `rise was ${reading.rise}`);
    assert.equal(reading.frames, STEPS);
  });
});

describe("expectedShape", () => {
  it("names the textbook contour for each tone", () => {
    assert.equal(expectedShape(1), "level");
    assert.equal(expectedShape(2), "rise");
    assert.equal(expectedShape(3), "dip");
    assert.equal(expectedShape(4), "fall");
  });
});

describe("matchesTone", () => {
  it("holds a third tone to the dip, not to anything low", () => {
    const falling = classifySemitones(contour((t) => -5 * t));
    assert.equal(matchesTone(3, falling), false);
    assert.equal(matchesTone(4, falling), true);
  });
});

describe("quartetScore", () => {
  it("counts the tones a take reads correctly", () => {
    const reading = (shape: "level" | "rise" | "dip" | "fall") => ({
      shape,
      rise: 0,
      span: 0,
      frames: 30,
      dipDepth: 0,
      medianHz: 0,
    });
    const score = quartetScore([
      { tone: 1, reading: reading("level") },
      { tone: 2, reading: reading("rise") },
      { tone: 3, reading: reading("fall") },
      { tone: 4, reading: reading("fall") },
    ]);
    assert.equal(score, 3);
  });
});

describe("applyRegister", () => {
  const reading = (shape: "level" | "rise" | "dip" | "fall", medianHz: number) => ({
    shape,
    rise: 0,
    span: 0,
    frames: 30,
    dipDepth: 0,
    medianHz,
  });

  it("relabels a level that sits well below the take's highest tone", () => {
    // 200 Hz first tone, 120 Hz third: 8.8 semitones down, which is the half-third
    // tone and not a first tone.
    const [first, , third] = applyRegister([
      reading("level", 200),
      reading("rise", 150),
      reading("level", 120),
      reading("fall", 210),
    ]);
    assert.equal(first.shape, "level");
    assert.equal(third.shape, "low");
  });

  it("leaves a level alone when it is close to the reference", () => {
    const [, , third] = applyRegister([reading("level", 200), reading("rise", 150), reading("level", 190)]);
    assert.equal(third.shape, "level");
  });

  it("counts a low level as a third tone but not as a first", () => {
    const low = { ...reading("level", 120), shape: "low" as const };
    assert.equal(matchesTone(3, low), true);
    assert.equal(matchesTone(1, low), false);
    assert.equal(shapeMatchesTone(3, "low"), true);
    assert.equal(shapeMatchesTone(3, "fall"), false);
  });

  it("does nothing without at least two voiced clips", () => {
    const input = [reading("level", 120)];
    assert.deepEqual(applyRegister(input), input);
  });
});
