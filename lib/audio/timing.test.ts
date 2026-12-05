import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AudioSegment } from "./types";
import { CLIP_GAP_MS, fitSectionsToSegments, fitSegmentsToAudio } from "./timing";

const segment = (over: Partial<AudioSegment>): AudioSegment => ({
  id: "s",
  section: "warmup",
  kind: "model",
  atMs: 0,
  durationMs: 700,
  speaker: "tutor",
  ...over,
});

const audio = { w1: "/audio/zh/a.mp3", w2: "/audio/zh/b.mp3" };

describe("fitSegmentsToAudio", () => {
  it("grows a slot to the clip's real length plus a breath", () => {
    // 你好 is 1,392 ms of audio in a 700 ms slot: the old timeline cut it off
    // halfway through 好.
    const one = segment({ id: "a", atMs: 0, durationMs: 700, audioKey: "w1" });
    const fit = fitSegmentsToAudio([one], { audio, durations: { w1: 1392 } });
    assert.equal(fit.segments[0].durationMs, 1392 + CLIP_GAP_MS);
    assert.equal(fit.extended, 1);
    assert.equal(fit.addedMs, 942);
  });

  it("shifts everything after a grown slot, so nothing overlaps", () => {
    const fit = fitSegmentsToAudio(
      [
        segment({ id: "a", atMs: 0, durationMs: 700, audioKey: "w1" }),
        segment({ id: "b", atMs: 700, durationMs: 700, audioKey: "w2" }),
      ],
      { audio, durations: { w1: 1392, w2: 700 } },
    );
    assert.equal(fit.segments[1].atMs, 1392 + CLIP_GAP_MS);
    // A clip that exactly fills its slot still gets the breath: otherwise the
    // next line lands on the last syllable.
    assert.equal(fit.segments[1].durationMs, 700 + CLIP_GAP_MS);
  });

  it("keeps a slot that already has room for the clip and its pause", () => {
    const gap = segment({ id: "g", atMs: 0, durationMs: 900, audioKey: "w1" });
    const fit = fitSegmentsToAudio([gap], { audio, durations: { w1: 600 } });
    assert.equal(fit.segments[0].durationMs, 900);
    assert.equal(fit.extended, 0);
  });

  it("never shortens a slot, even when the clip is much shorter", () => {
    // A 4.9 s response gap with a 1.2 s prompt: the gap is the point, and
    // shrinking it rushes a learner who is repeating the line.
    const gap = segment({ id: "g", atMs: 0, durationMs: 4900, audioKey: "w1" });
    const fit = fitSegmentsToAudio([gap], { audio, durations: { w1: 1200 } });
    assert.equal(fit.segments[0].durationMs, 4900);
    assert.equal(fit.extended, 0);
    assert.equal(fit.addedMs, 0);
  });

  it("leaves a segment alone when its clip is not attached", () => {
    // A key the manifest knows but the lesson did not resolve is not played, so
    // its duration says nothing about the timeline.
    const fit = fitSegmentsToAudio([segment({ id: "a", audioKey: "w1" })], {
      audio: {},
      durations: { w1: 5000 },
    });
    assert.equal(fit.segments[0].durationMs, 700);
    assert.equal(fit.extended, 0);
  });

  it("leaves an untimed segment alone, because nothing knows its length", () => {
    const fit = fitSegmentsToAudio([segment({ id: "a", audioKey: "w9" })], {
      audio: { ...audio, w9: "/audio/zh/c.mp3" },
      durations: {},
    });
    assert.equal(fit.segments[0].durationMs, 700);
    assert.equal(fit.extended, 0);
  });

  it("rejects nonsense durations instead of stretching to them", () => {
    const fit = fitSegmentsToAudio([segment({ id: "a", audioKey: "w1" })], {
      audio,
      durations: { w1: Number.NaN },
    });
    assert.equal(fit.segments[0].durationMs, 700);
  });

  it("does not mutate the segments it was given", () => {
    const original = [segment({ id: "a", audioKey: "w1" })];
    fitSegmentsToAudio(original, { audio, durations: { w1: 2000 } });
    assert.equal(original[0].durationMs, 700);
    assert.equal(original[0].atMs, 0);
  });
});

describe("fitSectionsToSegments", () => {
  it("reads section bounds from the fitted segments", () => {
    const fitted = fitSegmentsToAudio(
      [
        segment({ id: "a", section: "warmup", atMs: 0, durationMs: 700, audioKey: "w1" }),
        segment({ id: "b", section: "ear", atMs: 700, durationMs: 700, audioKey: "w2" }),
      ],
      { audio, durations: { w1: 2000, w2: 1000 } },
    ).segments;
    const sections = fitSectionsToSegments(
      [
        { id: "warmup", label: "Warm up", startMs: 0, endMs: 700 },
        { id: "ear", label: "Ear", startMs: 700, endMs: 1400 },
      ],
      fitted,
    );
    assert.equal(sections[0].endMs, 2000 + CLIP_GAP_MS);
    assert.equal(sections[1].startMs, 2000 + CLIP_GAP_MS);
    assert.equal(sections[0].label, "Warm up");
  });

  it("keeps a section with no segments where it was", () => {
    const sections = fitSectionsToSegments(
      [{ id: "close", label: "Close", startMs: 10, endMs: 20 }],
      [],
    );
    assert.deepEqual(sections, [{ id: "close", label: "Close", startMs: 10, endMs: 20 }]);
  });
});
