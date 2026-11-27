import assert from "node:assert/strict";
import test from "node:test";

import {
  clearCompletedUnits,
  COMPLETED_UNITS_KEY,
  isUnitComplete,
  markUnitComplete,
  parseCompletedUnits,
  readCompletedUnits,
} from "./local-progress";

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

test("parseCompletedUnits rejects malformed ids and duplicates", () => {
  assert.deepEqual(parseCompletedUnits(null), []);
  assert.deepEqual(parseCompletedUnits("not json"), []);
  assert.deepEqual(parseCompletedUnits("{}"), []);
  assert.deepEqual(
    parseCompletedUnits(JSON.stringify(["hsk1-u001", "hsk1-u001", "unit-1", 7, "hsk7-u040"])),
    ["hsk1-u001", "hsk7-u040"],
  );
});

test("markUnitComplete persists valid ids exactly once", () => {
  const storage = new MemoryStorage();
  assert.deepEqual(markUnitComplete("hsk1-u001", storage), ["hsk1-u001"]);
  assert.deepEqual(markUnitComplete("hsk1-u001", storage), ["hsk1-u001"]);
  assert.deepEqual(markUnitComplete("bogus", storage), ["hsk1-u001"]);
  assert.equal(storage.getItem(COMPLETED_UNITS_KEY), JSON.stringify(["hsk1-u001"]));
  assert.equal(isUnitComplete("hsk1-u001", storage), true);
  assert.equal(isUnitComplete("hsk2-u001", storage), false);
});

test("a blocked storage read fails closed and writes do not throw", () => {
  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  } as unknown as Storage;
  assert.deepEqual(readCompletedUnits(blocked), []);
  assert.deepEqual(markUnitComplete("hsk1-u001", blocked), []);
});

test("clearCompletedUnits removes the record", () => {
  const storage = new MemoryStorage();
  markUnitComplete("hsk1-u001", storage);
  clearCompletedUnits(storage);
  assert.deepEqual(readCompletedUnits(storage), []);
});
