/**
 * How long the loop takes to say something, in the learner's browser.
 *
 * The exit gate for S5 asks for a measured first-token p95 *reported*, not a
 * number written down once. A single stopwatch reading on the author's laptop is
 * a claim; a bounded sample kept on the learner's device and shown on the page is
 * a measurement, and it is the only kind that can catch a regression on someone
 * else's network.
 *
 * Bounded and disposable: the last `MAX_SAMPLES` turns, no identifiers, no
 * upload. This follows the app's `dao.*` browser-storage convention and is wiped
 * with the rest of the local data.
 */

import { percentile } from "./stream";

export const SPEAKING_LATENCY_KEY = "dao.speaking.latency.v1";

/** A month of daily loops at four exchanges. Older samples stop describing this build. */
export const MAX_SAMPLES = 120;

export interface LatencySample {
  /** ISO timestamp of the turn, used only for ordering and trimming. */
  at: string;
  firstTokenMs: number;
  totalMs: number;
  source: "authored" | "model";
}

export interface LatencySummary {
  count: number;
  p50: number | null;
  p95: number | null;
  worst: number | null;
  /** Samples measured against a model, which is the path with real latency. */
  modelCount: number;
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseSample(value: unknown): LatencySample | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.at !== "string" || Number.isNaN(Date.parse(record.at))) return null;
  if (record.source !== "authored" && record.source !== "model") return null;
  for (const key of ["firstTokenMs", "totalMs"] as const) {
    const candidate = record[key];
    if (typeof candidate !== "number" || !Number.isFinite(candidate) || candidate < 0) return null;
  }
  return {
    at: record.at,
    firstTokenMs: record.firstTokenMs as number,
    totalMs: record.totalMs as number,
    source: record.source,
  };
}

export function readLatencySamples(storage?: Storage): LatencySample[] {
  const store = storageOf(storage);
  if (!store) return [];
  let raw: string | null;
  try {
    raw = store.getItem(SPEAKING_LATENCY_KEY);
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const samples: LatencySample[] = [];
  for (const entry of parsed) {
    const sample = parseSample(entry);
    if (sample) samples.push(sample);
  }
  return samples.sort((left, right) => left.at.localeCompare(right.at));
}

export function recordLatencySample(
  sample: LatencySample,
  storage?: Storage,
): { samples: LatencySample[]; saved: boolean } {
  const existing = readLatencySamples(storage).filter((entry) => entry.at !== sample.at);
  const samples = [...existing, sample]
    .sort((left, right) => left.at.localeCompare(right.at))
    .slice(-MAX_SAMPLES);

  const store = storageOf(storage);
  if (!store) return { samples, saved: false };
  try {
    store.setItem(SPEAKING_LATENCY_KEY, JSON.stringify(samples));
    return { samples, saved: true };
  } catch {
    // The scorecard is already on screen by the time this runs; a full or
    // blocked store must not take it away.
    return { samples, saved: false };
  }
}

export function latencySummary(samples: ReadonlyArray<LatencySample>): LatencySummary {
  const firstTokens = samples.map((sample) => sample.firstTokenMs);
  return {
    count: samples.length,
    p50: percentile(firstTokens, 50),
    p95: percentile(firstTokens, 95),
    worst: firstTokens.length === 0 ? null : Math.max(...firstTokens),
    modelCount: samples.filter((sample) => sample.source === "model").length,
  };
}

/** `"430 ms"`, or null when there is nothing measured yet. */
export function formatMillis(value: number | null): string | null {
  if (value === null) return null;
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(1)} s`;
}

/** The one line the loop shows. Says how many turns it is based on, always. */
export function latencyLine(summary: LatencySummary): string | null {
  const p95 = formatMillis(summary.p95);
  if (p95 === null) return null;
  const sample = summary.count === 1 ? "1 turn" : `${summary.count} turns`;
  return `First response p95: ${p95} across ${sample} on this device.`;
}
