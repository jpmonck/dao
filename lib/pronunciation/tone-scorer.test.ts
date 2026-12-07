/**
 * Tests for the pitch-contour tone scorer.
 *
 * Run with: npx tsx --test lib/pronunciation/tone-scorer.test.ts
 *
 * These tests use synthetic contours built from TONE_TEMPLATES plus a
 * deterministic pseudo-random noise source. No unseeded randomness: the
 * results must be reproducible, and the source tree is audited for fabricated
 * scoring.
 *
 * What these tests prove:
 *  - the DTW + threshold machinery separates template shapes,
 *  - semitone normalisation is speaker-relative (invariant to pitch scaling),
 *  - DTW is reflexive and symmetric to floating-point tolerance,
 *  - the pitch tracker returns no NaNs and gates out silence.
 *
 * What they do NOT prove: that the thresholds match human ratings. That needs
 * the calibrated golden set described in docs/research/PRONUNCIATION.md §7.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { TONE_TEMPLATES } from '../audio/types';
import {
  decodeWavToMonoFloat32,
  dtwDistance,
  extractPitchContour,
  normaliseContour,
  scoreSequence,
  scoreTone,
  stabiliseOctaves,
  templateAsSemitones,
  toSemitones,
  type PitchContour,
} from './tone-scorer';
import type { ToneNumber } from './types';

/** Deterministic 32-bit LCG; returns values in [0, 1). */
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Symmetric uniform noise in [-amplitude, amplitude]. */
function addNoise(values: number[], amplitude: number, seed: number): number[] {
  const random = makeRandom(seed);
  return values.map((value) => value + (random() * 2 - 1) * amplitude);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
}

/** A smooth synthetic F0 track: a quadratic sweep at the given average pitch. */
function synthTone(tone: ToneNumber, noiseAmplitude = 0.15, seed = 7): number[] {
  return addNoise(templateAsSemitones(tone), noiseAmplitude, seed);
}

test('TONE_TEMPLATES covers every tone with a non-empty contour', () => {
  for (const tone of [0, 1, 2, 3, 4] as ToneNumber[]) {
    assert.ok(TONE_TEMPLATES[tone].length >= 5, `tone ${tone} template is too short`);
    assert.ok(
      templateAsSemitones(tone).every(Number.isFinite),
      `tone ${tone} template must produce finite semitones`,
    );
  }
});

test('scoreTone matches the correct synthetic tone', () => {
  for (const tone of [0, 1, 2, 3, 4] as ToneNumber[]) {
    const observed = synthTone(tone, 0.15, 100 + tone);
    const result = scoreTone(observed, tone);
    assert.equal(
      result.verdict,
      'match',
      `tone ${tone} should match its own template (distance ${result.distance.toFixed(3)})`,
    );
    assert.ok(result.score >= 60, `tone ${tone} score should be high, got ${result.score}`);
  }
});

test('scoreTone rejects the opposite tone: T1 observed against T4', () => {
  const t1 = synthTone(1, 0.15, 11);
  const t4 = synthTone(4, 0.15, 12);

  const flatAgainstFalling = scoreTone(t1, 4);
  assert.equal(flatAgainstFalling.verdict, 'wrong');
  assert.ok(flatAgainstFalling.distance > 1.6);

  // ...and the reverse comparison, so this is not an artefact of one direction.
  const fallingAgainstFlat = scoreTone(t4, 1);
  assert.equal(fallingAgainstFlat.verdict, 'wrong');
  assert.ok(fallingAgainstFlat.distance > 1.6);
});

test('toSemitones is speaker-relative: pitch scaling leaves the contour unchanged', () => {
  const hz = [110, 125, 140, 132, 150, 145, 118];

  // Multiplying every Hz value by 2^(3/12) is exactly "add 3 semitones to
  // every value". The median-relative contour must not change.
  const pitchShift = Math.pow(2, 3 / 12);
  const shifted = hz.map((value) => value * pitchShift);

  const base = toSemitones(hz);
  const shiftedContour = toSemitones(shifted);

  assert.equal(base.length, shiftedContour.length);
  for (let i = 0; i < base.length; i++) {
    assert.ok(
      Math.abs(base[i] - shiftedContour[i]) < 1e-9,
      `point ${i}: ${base[i]} vs ${shiftedContour[i]}`,
    );
  }
  assert.ok(Math.abs(median(base)) < 1e-9, 'the contour should be centred on its own median');

  // Note: adding a constant in Hz (e.g. 110 -> 140) is NOT invariant, because
  // semitone distance is a log ratio. Speaker normalisation removes level, not
  // additive offsets; a pitch shift is multiplicative in Hz.
});

test('toSemitones ignores unvoiced (zero) values and returns empty for silence', () => {
  assert.deepEqual(toSemitones([]), []);
  assert.deepEqual(toSemitones([0, 0, 0]), []);
  assert.deepEqual(toSemitones([0, 120, 0, 120]), [0, 0]);
});

test('normaliseContour resamples to a fixed length and preserves a flat contour', () => {
  const flat = normaliseContour([0, 0, 0], 20);
  assert.equal(flat.length, 20);
  assert.ok(flat.every((value) => Math.abs(value) < 1e-12));

  const ramp = normaliseContour([-2, 0, 2], 20);
  assert.equal(ramp.length, 20);
  assert.ok(Math.abs(ramp[0] - -2) < 1e-12);
  assert.ok(Math.abs(ramp[ramp.length - 1] - 2) < 1e-12);

  assert.deepEqual(normaliseContour([], 20), []);
});

test('dtwDistance(a, a) is exactly 0', () => {
  const a = normaliseContour([-2, -1, 0.5, 1.5, 2], 20);
  assert.equal(dtwDistance(a, a), 0);
  assert.equal(dtwDistance([], []), 0);
});

test('dtwDistance is symmetric to floating-point tolerance', () => {
  const a = normaliseContour([-2, -1, 0.5, 1.5, 2], 20);
  const b = normaliseContour([2, 1.5, 0.5, -1.5, -2], 17); // deliberately different length
  const forward = dtwDistance(a, b);
  const backward = dtwDistance(b, a);

  assert.ok(Number.isFinite(forward));
  assert.ok(
    Math.abs(forward - backward) <= 1e-9,
    `expected symmetry, got ${forward} vs ${backward}`,
  );
});

test('dtwDistance is small for warped copies and large for opposite shapes', () => {
  const a = normaliseContour([0, 1, 2, 3, 4], 20);
  const stretched = normaliseContour([0, 0, 1, 1, 2, 2, 3, 3, 4, 4], 20);
  const reversed = normaliseContour([4, 3, 2, 1, 0], 20);

  assert.ok(dtwDistance(a, stretched) < 0.5);
  assert.ok(dtwDistance(a, reversed) > 1.5);
});

test('extractPitchContour returns an empty, NaN-free contour for silence', () => {
  const contour = extractPitchContour(new Float32Array(16000), 16000);

  assert.equal(contour.times.length, contour.hz.length);
  assert.equal(contour.hz.length, 0, 'all-zero audio must be entirely unvoiced');
  assert.ok(!contour.hz.some((value) => Number.isNaN(value)));
});

test('extractPitchContour tracks a synthetic 150 Hz vowel', () => {
  const sampleRate = 16000;
  const samples = new Float32Array(sampleRate); // 1 second
  for (let i = 0; i < samples.length; i++) {
    // Add a second harmonic so the frame is not a pure sinusoid.
    samples[i] =
      0.3 * Math.sin((2 * Math.PI * 150 * i) / sampleRate) +
      0.1 * Math.sin((2 * Math.PI * 300 * i) / sampleRate);
  }

  const contour: PitchContour = extractPitchContour(samples, sampleRate);
  assert.ok(contour.hz.length > 20, 'expected many voiced frames');
  assert.equal(contour.times.length, contour.hz.length);
  assert.ok(contour.times.every(Number.isFinite));
  assert.ok(contour.hz.every(Number.isFinite));

  const measured = median(contour.hz);
  assert.ok(
    Math.abs(measured - 150) < 5,
    `expected ~150 Hz, measured median ${measured.toFixed(1)} Hz`,
  );
});

test('extractPitchContour follows a falling glide through the WAV decoder', () => {
  // End-to-end: encode a WAV, decode it, track it. The unit tests above track
  // Float32Arrays directly, so a decoder that mangled samples would go unnoticed
  // while every contour test still passed.
  const sampleRate = 16000;
  const frames = Math.round(sampleRate * 1.2);
  const samples = new Float32Array(frames);
  let phase = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / frames;
    const hz = 250 - 120 * t;
    phase += (2 * Math.PI * hz) / sampleRate;
    samples[i] =
      0.4 * Math.sin(phase) + 0.2 * Math.sin(2 * phase) + 0.1 * Math.sin(3 * phase);
  }

  const decoded = decodeWavToMonoFloat32(encodePcm16Wav(samples, sampleRate));
  assert.ok(decoded);

  const contour = extractPitchContour(decoded.samples, decoded.sampleRate);
  assert.ok(contour.hz.length > 40, 'expected a voiced contour for the whole glide');

  const edge = Math.max(3, Math.round(contour.hz.length * 0.15));
  const start = median(contour.hz.slice(0, edge));
  const end = median(contour.hz.slice(-edge));
  const dropSemitones = 12 * Math.log2(start / end);

  // The true glide falls 11.3 semitones; anything under 8 means the tracker is
  // flattening the trajectory, which is the failure mode that makes tone
  // scoring meaningless even when every frame is individually "correct".
  assert.ok(
    dropSemitones > 8,
    `expected the contour to fall ~11 semitones, measured ${dropSemitones.toFixed(1)} ` +
      `(${start.toFixed(0)} Hz -> ${end.toFixed(0)} Hz)`,
  );
});

test('stabiliseOctaves repairs a whole run of slipped frames, not just one', () => {
  // Measured on Xiaoshuang's 妈: the tracker holds ~390 Hz for eleven frames,
  // drops to ~205 Hz — a half-frequency lock, 11.6 semitones down — for nine
  // frames, then returns. Read as a contour that is a 10.8-semitone fall, which is
  // why her first tone measured as a fourth tone in 84% of clips.
  //
  // The old threshold was 12 semitones, so a gap of 11.6 was *under* it and was
  // skipped: the commonest slip in the corpus was the one case the repair could
  // not see.
  const slip = toSemitones([
    363, 361, 379, 385, 383, 383, 384, 385, 387, 390, 395, 400, 400, 205, 206,
    206, 206, 206, 207, 208, 209, 209, 400,
  ]);
  const repaired = stabiliseOctaves(slip);
  const body = repaired.slice(2, 22);
  assert.ok(
    Math.max(...body.map(Math.abs)) < 2,
    `the slipped frames should sit with the rest of the tone, got ${body.map((v) => v.toFixed(1)).join(',')}`,
  );
});

test('stabiliseOctaves keeps a real leap that is not near an octave', () => {
  // A low third tone followed by a high first really is nine semitones apart. That
  // is 3 away from an octave, so it is movement, not a tracker error — the
  // property a flat threshold cannot express and the reason T3 recall used to
  // collapse when the threshold was tightened.
  const leap = stabiliseOctaves([0, 0, 0, 0, 0, 9, 9, 9, 9]);
  assert.deepEqual(leap, [0, 0, 0, 0, 0, 9, 9, 9, 9]);
});

test('stabiliseOctaves repairs single-frame octave slips and keeps real movement', () => {
  // A flat tone with two frames that dropped an octave: creak or a breathy
  // onset, the most common tracker failure in real speech.
  const slipped = [0, 0.2, -0.1, 0.1, -12.2, 0.05, 0.1, -0.05, -24.4, 0.0, -0.1];
  const repaired = stabiliseOctaves(slipped);
  assert.ok(
    Math.max(...repaired.map(Math.abs)) < 1,
    `octave slips should be pulled back to the contour, got ${repaired.map((v) => v.toFixed(1)).join(',')}`,
  );

  // A genuine T3 — down 4 semitones and back up — must survive untouched. This
  // is the property that stops the repair from flattening every tone into T1.
  const dip = normaliseContour([0, -1, -2, -3, -4, -4, -3, -1, 1, 2], 40);
  const kept = stabiliseOctaves(dip);
  assert.ok(Math.abs(Math.min(...kept) + 4) < 0.3, 'the dip must remain four semitones deep');
  assert.ok(Math.abs(Math.max(...kept) - 2) < 0.3, 'the recovery must remain two semitones up');

  assert.deepEqual(stabiliseOctaves([]), []);
  assert.deepEqual(stabiliseOctaves([Number.NaN, 1]), [1]);
});

test('scoreSequence splits a contour proportionally by syllable count', () => {
  // A falling contour over four syllables: every slice should echo the fall.
  const contour = normaliseContour([4, 2, 0, -2, -4], 40);
  const sequence = scoreSequence(contour, [4, 4, 4, 4]);

  assert.equal(sequence.perSyllable.length, 4);
  assert.ok(sequence.overall >= 0 && sequence.overall <= 100);
  assert.ok(sequence.perSyllable.every((syllable) => syllable.expectedTone === 4));

  assert.deepEqual(scoreSequence([], [1, 2]), { perSyllable: [], overall: 0 });
  assert.deepEqual(scoreSequence([0, 1, 2], []), { perSyllable: [], overall: 0 });
});

test('decodeWavToMonoFloat32 reads a 16-bit mono WAV and rejects non-WAV', () => {
  const sampleRate = 16000;
  const frameCount = 800;
  const samples = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    samples[i] = 0.5 * Math.sin((2 * Math.PI * 200 * i) / sampleRate);
  }

  const wav = encodePcm16Wav(samples, sampleRate);
  const decoded = decodeWavToMonoFloat32(wav);

  assert.ok(decoded);
  assert.equal(decoded?.sampleRate, sampleRate);
  assert.equal(decoded?.channels, 1);
  assert.equal(decoded?.samples.length, frameCount);
  assert.ok(Math.abs((decoded?.durationMs ?? 0) - 50) < 1);

  for (let i = 0; i < 10; i++) {
    assert.ok(Math.abs((decoded?.samples[i] ?? 0) - samples[i]) < 1 / 32768);
  }

  assert.equal(decodeWavToMonoFloat32(new Uint8Array([0, 1, 2, 3])), null);
});

/** Minimal 16-bit mono PCM WAV encoder for the decoder test. */
function encodePcm16Wav(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeTag = (offset: number, text: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeTag(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeTag(8, 'WAVE');
  writeTag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeTag(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Uint8Array(buffer);
}
