import assert from "node:assert/strict";
import test from "node:test";

import type { PlacementResult } from "./test";
import {
  clearStoredPlacement,
  parseStoredPlacement,
  PLACEMENT_STORAGE_KEY,
  readStoredPlacement,
  saveStoredPlacement,
  toStoredPlacement,
  type StoredPlacement,
} from "./local";

class MemoryStorage implements Storage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

function result(overrides: Partial<PlacementResult> = {}): PlacementResult {
  return {
    answered: 18,
    totalItems: 20,
    correct: 14,
    overallAccuracy: 0.777,
    perBand: [],
    estimatedBand: 3,
    estimatedKnownWords: 812.4,
    recommendedUnitId: "hsk3-u001",
    recommendedUnitTitle: "Getting things done 1",
    confidence: "high",
    confidenceReason: "Enough items answered in HSK 3.",
    rationale: "You answered HSK 3 items well.",
    ...overrides,
  };
}

test("a graded result projects into a rounded, clamped record", () => {
  const stored = toStoredPlacement(result(), new Date("2026-11-27T10:00:00Z"));
  assert.deepEqual(stored, {
    band: 3,
    unitId: "hsk3-u001",
    unitTitle: "Getting things done 1",
    knownWords: 812,
    accuracy: 0.777,
    takenAt: "2026-11-27T10:00:00.000Z",
  });

  const wild = toStoredPlacement(
    result({ overallAccuracy: 4, estimatedKnownWords: -30 }),
  );
  assert.equal(wild.accuracy, 1);
  assert.equal(wild.knownWords, 0);
});

test("stored placements round-trip through storage", () => {
  const storage = new MemoryStorage();
  const stored = toStoredPlacement(result());

  saveStoredPlacement(stored, storage);
  assert.equal(storage.getItem(PLACEMENT_STORAGE_KEY) !== null, true);
  assert.deepEqual(readStoredPlacement(storage), stored);

  clearStoredPlacement(storage);
  assert.equal(readStoredPlacement(storage), null);
});

test("reports whether the placement was kept", () => {
  const stored = toStoredPlacement(result());
  assert.equal(saveStoredPlacement(stored, new MemoryStorage()).saved, true);
  const blocked = {
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {},
  } as unknown as Storage;
  assert.equal(saveStoredPlacement(stored, blocked).saved, false);
});

test("corrupt or hand-edited records are rejected rather than trusted", () => {
  assert.equal(parseStoredPlacement(null), null);
  assert.equal(parseStoredPlacement(""), null);
  assert.equal(parseStoredPlacement("not json"), null);
  assert.equal(parseStoredPlacement("[]"), null);
  assert.equal(parseStoredPlacement('{"band":1}'), null, "missing unit");
  assert.equal(
    parseStoredPlacement(
      JSON.stringify({ band: 9, unitId: "x", unitTitle: "y", takenAt: "nope" }),
    )?.band,
    undefined,
    "band 9 is not a band",
  );

  const repaired = parseStoredPlacement(
    JSON.stringify({
      band: 2,
      unitId: "hsk2-u003",
      unitTitle: "Unit",
      knownWords: "lots",
      accuracy: 12,
      takenAt: "not a date",
    }),
  );
  assert.ok(repaired);
  assert.equal(repaired.band, 2);
  assert.equal(repaired.knownWords, 0);
  assert.equal(repaired.accuracy, 1);
  assert.equal(repaired.takenAt, new Date(0).toISOString());

  const stored: StoredPlacement = {
    band: 1,
    unitId: "hsk1-u001",
    unitTitle: "First words 1",
    knownWords: 12,
    accuracy: 0.5,
    takenAt: new Date(0).toISOString(),
  };
  assert.equal(parseStoredPlacement(JSON.stringify(stored))?.unitId, "hsk1-u001");
});
