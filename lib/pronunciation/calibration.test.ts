import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildVoiceCalibration,
  calibrationSpanSt,
  parseVoiceCalibration,
  readVoiceCalibration,
  spaceFromCalibration,
  writeVoiceCalibration,
  CALIBRATION_KEY,
  MIN_CALIBRATION_SYLLABLES,
  MIN_CALIBRATION_SPAN_ST,
  type VoiceCalibration,
} from "@/lib/pronunciation/calibration";
import { gradeCitation, wordTierIsGradeable } from "@/lib/pronunciation/grading";
import { chaoLevel } from "@/lib/pronunciation/speaker-space";

/** A 妈麻马骂 take: T1 at the top, T3 at the bottom, T2 rising, T4 falling. */
function take(referenceHz = 200): number[][] {
  const at = (semitones: number) => referenceHz * 2 ** (semitones / 12);
  return [
    Array.from({ length: 12 }, () => at(5)), // 妈 T1, high and level
    Array.from({ length: 12 }, (_, i) => at(1 + (2 * i) / 11)), // 麻 T2, rising
    Array.from({ length: 12 }, (_, i) => at(-1 - 2 * Math.sin((Math.PI * i) / 11))), // 马 T3, dip
    Array.from({ length: 12 }, (_, i) => at(5 - (7 * i) / 11)), // 骂 T4, falling
  ];
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    data,
  };
}

describe("voice calibration", () => {
  it("builds a space from one 妈麻马骂 take", () => {
    const calibration = buildVoiceCalibration(take(), 1_700_000_000_000);
    assert.ok(calibration, "a four-tone take should calibrate");
    assert.equal(calibration.syllables, MIN_CALIBRATION_SYLLABLES);
    assert.ok(calibration.lowSt < 0, "the range should reach below the median");
    assert.ok(calibration.highSt > 0, "the range should reach above the median");
    assert.ok(calibrationSpanSt(calibration) >= MIN_CALIBRATION_SPAN_ST);
    // The reference is the median of the whole take, which sits near the middle
    // of the four tones rather than at the 200 Hz the fixture happened to use.
    assert.ok(calibration.referenceHz > 150 && calibration.referenceHz < 260);
    assert.ok(calibration.lowSt < 0 && calibration.highSt > 0, "0 st should fall inside the range");
  });

  it("refuses a take with too few syllables", () => {
    assert.equal(buildVoiceCalibration(take().slice(0, 3)), null);
  });

  it("refuses a monotone, because a stretched range invents grades", () => {
    const flat = Array.from({ length: MIN_CALIBRATION_SYLLABLES }, () =>
      Array.from({ length: 10 }, () => 200),
    );
    assert.equal(buildVoiceCalibration(flat), null);
  });

  it("ignores syllables with no usable frames", () => {
    const withGap = [...take().slice(0, 3), [], [Number.NaN, Number.NaN], [Number.NaN]];
    assert.equal(buildVoiceCalibration(withGap), null, "three good syllables are not four");
  });

  it("round-trips through storage", () => {
    const calibration = buildVoiceCalibration(take());
    assert.ok(calibration);
    const storage = fakeStorage();
    assert.equal(writeVoiceCalibration(storage, calibration).saved, true);
    assert.deepEqual(readVoiceCalibration(storage), calibration);
    writeVoiceCalibration(storage, null);
    assert.equal(readVoiceCalibration(storage), null);
  });

  it("reports a refused write", () => {
    const blocked = {
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    };
    assert.equal(writeVoiceCalibration(blocked, buildVoiceCalibration(take())).saved, false);
    assert.equal(writeVoiceCalibration(null, null).saved, false);
  });

  it("rejects stored values that cannot be a voice", () => {
    assert.equal(parseVoiceCalibration(null), null);
    assert.equal(parseVoiceCalibration("200"), null);
    assert.equal(parseVoiceCalibration({ ...buildVoiceCalibration(take())!, referenceHz: 5 }), null);
    assert.equal(parseVoiceCalibration({ ...buildVoiceCalibration(take())!, lowSt: 0, highSt: 0 }), null);
    assert.equal(parseVoiceCalibration({ ...buildVoiceCalibration(take())!, syllables: 1 }), null);
  });

  it("tolerates a corrupt storage payload instead of throwing", () => {
    const storage = fakeStorage({ [CALIBRATION_KEY]: "{not json" });
    assert.equal(readVoiceCalibration(storage), null);
  });

  it("maps the stored range back into a speaker space", () => {
    const calibration = buildVoiceCalibration(take()) as VoiceCalibration;
    const space = spaceFromCalibration(calibration);
    assert.equal(space.source, "reference");
    assert.equal(space.lowSt, calibration.lowSt);
    assert.equal(chaoLevel(calibration.lowSt, space), 1);
    assert.equal(chaoLevel(calibration.highSt, space), 5);
  });
});

describe("citation grading", () => {
  const calibration = buildVoiceCalibration(take()) as VoiceCalibration;

  it("grades a syllable that matches the tone", () => {
    const high = Array.from({ length: 14 }, () => 200 * 2 ** (5 / 12));
    const grade = gradeCitation(high, 1, calibration);
    assert.ok(grade);
    assert.equal(grade.verdict, "match");
  });

  it("does not grade a syllable it cannot see", () => {
    assert.equal(gradeCitation([Number.NaN, 0, Number.NaN], 1, calibration), null);
    assert.equal(gradeCitation([], 1, calibration), null);
  });

  it("refuses to grade whole words until the word gate is passed", () => {
    assert.equal(wordTierIsGradeable(), false);
  });
});
