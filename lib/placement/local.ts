/**
 * Placement results kept in this browser.
 *
 * There is no account requirement to take the placement test, so the result
 * has nowhere to live except local storage. This module is deliberately tiny
 * and defensive: a corrupted, hand-edited or stale record must never break the
 * dashboard, it just means "no placement yet".
 *
 * The stored shape is versioned by the key, and every field is re-validated on
 * read rather than trusted.
 */

import type { HskBand } from "@/content/schema";

import type { PlacementResult } from "./test";

/** Bump the suffix when the stored shape changes incompatibly. */
export const PLACEMENT_STORAGE_KEY = "dao.placement.v1";

export interface StoredPlacement {
  band: HskBand;
  /** First unit of `band`, so the learner can start immediately. */
  unitId: string;
  unitTitle: string;
  /** Estimated vocabulary size, for progress framing. */
  knownWords: number;
  /** `correct / answered` at the time of the test. */
  accuracy: number;
  /** ISO timestamp. */
  takenAt: string;
}

const BANDS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

function isBand(value: unknown): value is HskBand {
  return typeof value === "number" && BANDS.includes(value);
}

/** Project a graded result into the small record the dashboard needs. */
export function toStoredPlacement(
  result: PlacementResult,
  now: Date = new Date(),
): StoredPlacement {
  return {
    band: result.estimatedBand,
    unitId: result.recommendedUnitId,
    unitTitle: result.recommendedUnitTitle,
    knownWords: Math.max(0, Math.round(result.estimatedKnownWords)),
    accuracy: Math.min(1, Math.max(0, result.overallAccuracy)),
    takenAt: now.toISOString(),
  };
}

/** Parse a stored record, returning null for anything untrustworthy. */
export function parseStoredPlacement(raw: string | null): StoredPlacement | null {
  if (!raw) return null;

  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;

  const record = value as Record<string, unknown>;
  if (!isBand(record.band)) return null;
  if (typeof record.unitId !== "string" || record.unitId.length === 0) return null;
  if (typeof record.unitTitle !== "string" || record.unitTitle.length === 0) return null;

  const knownWords =
    typeof record.knownWords === "number" && Number.isFinite(record.knownWords)
      ? Math.max(0, Math.round(record.knownWords))
      : 0;
  const accuracy =
    typeof record.accuracy === "number" && Number.isFinite(record.accuracy)
      ? Math.min(1, Math.max(0, record.accuracy))
      : 0;
  const takenAt =
    typeof record.takenAt === "string" && !Number.isNaN(Date.parse(record.takenAt))
      ? record.takenAt
      : new Date(0).toISOString();

  return {
    band: record.band,
    unitId: record.unitId,
    unitTitle: record.unitTitle,
    knownWords,
    accuracy,
    takenAt,
  };
}

function storageOf(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    // Storage can throw in private modes or when disabled by policy.
    return null;
  }
}

export function readStoredPlacement(storage?: Storage): StoredPlacement | null {
  const store = storageOf(storage);
  if (!store) return null;
  try {
    return parseStoredPlacement(store.getItem(PLACEMENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export interface PlacementWrite {
  /** False when this browser refused to keep the result. */
  saved: boolean;
}

export function saveStoredPlacement(
  placement: StoredPlacement,
  storage?: Storage,
): PlacementWrite {
  const store = storageOf(storage);
  if (!store) return { saved: false };
  try {
    store.setItem(PLACEMENT_STORAGE_KEY, JSON.stringify(placement));
    return { saved: true };
  } catch {
    // A full or blocked quota is not worth failing the report over.
    return { saved: false };
  }
}

export function clearStoredPlacement(storage?: Storage): void {
  const store = storageOf(storage);
  if (!store) return;
  try {
    store.removeItem(PLACEMENT_STORAGE_KEY);
  } catch {
    // Ignore: nothing to clear if storage is unavailable.
  }
}
