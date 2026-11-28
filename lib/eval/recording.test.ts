import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { auditTake, humanAudioPath, humanItemId, takeIndexFromName } from "@/lib/eval/recording";
import type { GoldenItem } from "@/lib/eval/golden";

const SAMPLE_RATE = 16_000;

function tone({ id = "ma1", tones = [1] as GoldenItem["tones"] } = {}): GoldenItem {
  return {
    id,
    text: tones.length === 1 ? "妈" : "公安",
    pinyin: tones.length === 1 ? "mā" : "gōng’ān",
    tones,
    tier: "synthetic",
    audio: `audio/${id}.wav`,
  };
}

/** A voiced 200 Hz tone, so the tracker finds a pitch. */
function voiced(seconds: number, amplitude = 0.3, hz = 200): Float32Array {
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));
  for (let index = 0; index < samples.length; index += 1) {
    samples[index] = amplitude * Math.sin((2 * Math.PI * hz * index) / SAMPLE_RATE);
  }
  return samples;
}

describe("take audit", () => {
  it("accepts a clean single-syllable take", () => {
    const audit = auditTake(voiced(0.8), SAMPLE_RATE, tone());
    assert.deepEqual(audit.issues, []);
    assert.equal(audit.boundaryConfidence, null, "one syllable has no boundary to find");
    assert.ok(audit.voicedFrames >= 8);
  });

  it("rejects a fragment", () => {
    const audit = auditTake(voiced(0.1), SAMPLE_RATE, tone());
    assert.ok(audit.issues.some((issue) => issue.startsWith("too short")));
  });

  it("rejects a file that probably holds two items", () => {
    const audit = auditTake(voiced(4), SAMPLE_RATE, tone());
    assert.ok(audit.issues.some((issue) => issue.startsWith("too long")));
  });

  it("rejects something too quiet to track", () => {
    const audit = auditTake(voiced(0.8, 0.01), SAMPLE_RATE, tone());
    assert.ok(audit.issues.some((issue) => issue.startsWith("too quiet")));
  });

  it("rejects clipping", () => {
    const clipped = voiced(0.8, 2);
    for (let index = 0; index < clipped.length; index += 1) clipped[index] = Math.max(-1, Math.min(1, clipped[index]!));
    const audit = auditTake(clipped, SAMPLE_RATE, tone());
    assert.ok(audit.issues.some((issue) => issue.includes("clipped")));
  });

  it("rejects silence, because silence has no tone", () => {
    const audit = auditTake(new Float32Array(SAMPLE_RATE), SAMPLE_RATE, tone());
    assert.ok(audit.issues.some((issue) => issue.includes("no stable pitch")));
  });

  it("measures boundary confidence for a word", () => {
    // Two voiced halves with a quiet gap: a real valley the aligner can find.
    const samples = new Float32Array(Math.round(1.2 * SAMPLE_RATE));
    for (let index = 0; index < samples.length; index += 1) {
      const seconds = index / SAMPLE_RATE;
      const gap = seconds > 0.55 && seconds < 0.65;
      samples[index] = gap ? 0 : 0.3 * Math.sin(2 * Math.PI * 200 * seconds);
    }
    const audit = auditTake(samples, SAMPLE_RATE, { ...tone(), tones: [1, 1] });
    assert.notEqual(audit.boundaryConfidence, null);
    assert.ok(audit.boundaryConfidence! > 0);
  });
});

describe("take naming", () => {
  const ids = ["ma1", "ma2", "w-gongan"];

  it("accepts a take number with any extension", () => {
    assert.equal(takeIndexFromName("1.wav", ids), 1);
    assert.equal(takeIndexFromName("003.m4a", ids), 3);
  });

  it("accepts a second attempt on the same take", () => {
    assert.equal(takeIndexFromName("003b.m4a", ids), 3);
    assert.equal(takeIndexFromName("2b.wav", ids), 2);
  });

  it("accepts the item id itself", () => {
    assert.equal(takeIndexFromName("w-gongan.wav", ids), 3);
    assert.equal(takeIndexFromName("MA1", ids), 1);
  });

  it("rejects a number outside the sheet", () => {
    assert.equal(takeIndexFromName("4.wav", ids), null);
    assert.equal(takeIndexFromName("0.wav", ids), null);
  });

  it("rejects noise", () => {
    assert.equal(takeIndexFromName("take one.wav", ids), null);
    assert.equal(takeIndexFromName(".wav", ids), null);
  });
});

describe("human tier naming", () => {
  it("keeps human takes in their own namespace", () => {
    assert.equal(humanItemId("ma1"), "h-ma1");
    assert.equal(humanAudioPath("ma1"), "audio/h-ma1.wav");
  });
});
