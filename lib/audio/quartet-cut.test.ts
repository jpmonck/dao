/**
 * Tests for the quartet cutter.
 *
 * `scripts/generate-tone-voices.ts` slices `妈，麻，马，骂。` into four clips
 * because Azure will not realise a citation tone on a bare character. If the
 * slicer is wrong, the corpus silently ships one tone twice — so the boundary
 * logic gets tests against synthetic audio whose answer is known.
 *
 * Run with: npx tsx --test lib/audio/quartet-cut.test.ts
 */

import test from "node:test";
import assert from "node:assert/strict";

import { cutQuartet, encodeWavPcm16 } from "./quartet-cut";
import { decodeWavToMonoFloat32 } from "../pronunciation/tone-scorer";

const RATE = 16_000;

/** `count` bursts of a sine, separated by silence. Amplitude per burst. */
function bursts(amplitudes: number[], burstMs = 200, gapMs = 250): Float32Array {
  const burst = Math.round((burstMs / 1000) * RATE);
  const gap = Math.round((gapMs / 1000) * RATE);
  const samples = new Float32Array(Math.round(0.1 * RATE) + amplitudes.length * (burst + gap));
  let cursor = Math.round(0.1 * RATE);
  amplitudes.forEach((amplitude) => {
    for (let index = 0; index < burst; index += 1) {
      samples[cursor + index] = amplitude * Math.sin((2 * Math.PI * 220 * index) / RATE);
    }
    cursor += burst + gap;
  });
  return samples;
}

test("cuts four comma-separated syllables into four clips", () => {
  const samples = bursts([0.5, 0.6, 0.5, 0.7]);
  const cuts = cutQuartet(samples, RATE);
  assert.ok(cuts, "four bursts must cut");
  assert.equal(cuts.length, 4);
  const burst = Math.round(0.2 * RATE);
  const gap = Math.round(0.25 * RATE);
  const lead = Math.round(0.1 * RATE);
  cuts.forEach((cut, index) => {
    const expected = lead + index * (burst + gap);
    // Each clip starts within the padding of its own burst and ends near its
    // end, never reaching into the next one.
    assert.ok(Math.abs(cut.from - expected) <= 0.03 * RATE, `clip ${index} starts at ${cut.from}`);
    assert.ok(cut.to > expected + burst * 0.8, `clip ${index} keeps the syllable`);
    assert.ok(cut.to < expected + burst + gap * 0.6, `clip ${index} stops before the next`);
  });
});

test("each cut is louder than the silence between cuts", () => {
  const samples = bursts([0.4, 0.8, 0.4, 0.8]);
  const cuts = cutQuartet(samples, RATE)!;
  const energy = (from: number, to: number) => {
    let sum = 0;
    for (let index = from; index < to; index += 1) sum += samples[index] ** 2;
    return Math.sqrt(sum / Math.max(1, to - from));
  };
  for (const cut of cuts) assert.ok(energy(cut.from, cut.to) > 0.15);
});

test("refuses audio with fewer syllables than asked for", () => {
  const single = bursts([0.5]);
  assert.equal(cutQuartet(single, RATE), null);
  assert.equal(cutQuartet(new Float32Array(0), RATE), null);
  assert.equal(cutQuartet(new Float32Array(RATE), RATE), null);
});

test("wav encoder round-trips through the corpus decoder", () => {
  const samples = bursts([0.5]);
  const wav = encodeWavPcm16(samples, RATE);
  const decoded = decodeWavToMonoFloat32(wav);
  assert.ok(decoded);
  assert.equal(decoded.sampleRate, RATE);
  assert.equal(decoded.samples.length, samples.length);
  for (let index = 0; index < samples.length; index += 97) {
    assert.ok(Math.abs(decoded.samples[index] - samples[index]) < 1 / 32000);
  }
});
