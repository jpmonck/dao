import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  UNIT_COMPLETED_AT_KEY,
  clearUnitCompletionTimes,
  readUnitCompletionTimes,
  recordUnitCompletion,
} from "@/lib/session/unit-clock";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  } as Storage;
}

const AT = new Date("2026-11-30T09:00:00.000Z");

describe("unit completion times", () => {
  it("writes next to the unit set, under its own key", () => {
    const storage = memoryStorage();
    storage.setItem("dao.units.v1", JSON.stringify(["hsk1-u001"]));
    recordUnitCompletion("hsk1-u001", AT, storage);

    assert.equal(readUnitCompletionTimes(storage).get("hsk1-u001"), AT.getTime());
    // The unit set itself is untouched: no migration, no format change.
    assert.equal(storage.getItem("dao.units.v1"), JSON.stringify(["hsk1-u001"]));
    assert.ok(storage.getItem(UNIT_COMPLETED_AT_KEY));
  });

  it("keeps the first completion, so reopening a unit does not move it into today", () => {
    const storage = memoryStorage();
    recordUnitCompletion("hsk1-u001", AT, storage);
    recordUnitCompletion("hsk1-u001", new Date("2026-12-01T09:00:00.000Z"), storage);
    assert.equal(readUnitCompletionTimes(storage).get("hsk1-u001"), AT.getTime());
  });

  it("ignores ids that are not spine units", () => {
    const storage = memoryStorage();
    recordUnitCompletion("bogus", AT, storage);
    assert.equal(readUnitCompletionTimes(storage).size, 0);
  });

  it("reads a missing key, and a corrupt one, as no times", () => {
    assert.equal(readUnitCompletionTimes(memoryStorage()).size, 0);
    const corrupt = memoryStorage();
    corrupt.setItem(UNIT_COMPLETED_AT_KEY, "{not json");
    assert.equal(readUnitCompletionTimes(corrupt).size, 0);
    corrupt.setItem(UNIT_COMPLETED_AT_KEY, JSON.stringify(["hsk1-u001"]));
    assert.equal(readUnitCompletionTimes(corrupt).size, 0);
  });

  it("drops entries with an unusable timestamp instead of trusting them", () => {
    const storage = memoryStorage();
    storage.setItem(
      UNIT_COMPLETED_AT_KEY,
      JSON.stringify({ "hsk1-u001": "not-a-date", "hsk1-u002": AT.toISOString() }),
    );
    const times = readUnitCompletionTimes(storage);
    assert.equal(times.has("hsk1-u001"), false);
    assert.equal(times.get("hsk1-u002"), AT.getTime());
  });

  it("survives a storage that throws", () => {
    const hostile = memoryStorage();
    hostile.getItem = () => {
      throw new Error("blocked");
    };
    hostile.setItem = () => {
      throw new Error("blocked");
    };
    assert.equal(readUnitCompletionTimes(hostile).size, 0);
    assert.doesNotThrow(() => recordUnitCompletion("hsk1-u001", AT, hostile));
  });

  it("can be cleared with progress", () => {
    const storage = memoryStorage();
    recordUnitCompletion("hsk1-u001", AT, storage);
    clearUnitCompletionTimes(storage);
    assert.equal(readUnitCompletionTimes(storage).size, 0);
  });
});
