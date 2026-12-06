/**
 * The audio path for `tone-shape.ts`: samples in, a judged contour out.
 *
 * Split from the classifier so the judgement itself stays a pure function that
 * tests can drive with synthetic contours, and so a client bundle that only
 * wants `ToneShape` never pulls the pitch tracker in with it.
 *
 * Callers must use this rather than rolling their own decode → semitones →
 * classify chain. The report (`pnpm tone:shape`) and the generator's carrier
 * selection have to measure the same way, or the generator optimises a number
 * nobody reports.
 */

import { extractPitchContour, stabiliseOctaves, toSemitones } from "@/lib/pronunciation/tone-scorer";

import { classifySemitones, type ShapeReading } from "./tone-shape";

export function readToneShape(samples: Float32Array, sampleRate: number): ShapeReading {
  const contour = extractPitchContour(samples, sampleRate);
  const voiced = contour.hz.filter((hz) => Number.isFinite(hz) && hz > 0).sort((a, b) => a - b);
  const medianHz = voiced.length > 0 ? voiced[Math.floor(voiced.length / 2)] : 0;
  const semitones = stabiliseOctaves(toSemitones(contour.hz));
  return classifySemitones(semitones, medianHz);
}
