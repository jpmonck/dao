import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { SpeakingRepair } from "./score";
import {
  SPEAKING_REPAIR_KEY,
  clearSpeakingRepair,
  readSpeakingRepair,
  saveSpeakingRepair,
} from "./repair";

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

const REPAIR: SpeakingRepair = {
  at: "2026-11-29T10:00:00.000Z",
  exchangeId: "hsk1-u001.2",
  unitId: "hsk1-u001",
  hanzi: "是，我是学生。",
  pinyin: "shì，wǒ shì xué sheng。",
  en: "Yes, I'm a student.",
  why: "The recogniser heard 「今天我学生」 instead of 「是，我是学生。」",
  tones: [2, 4],
};

describe("speaking repair", () => {
  it("round-trips the one line tomorrow starts from", () => {
    const storage = new MemoryStorage();
    saveSpeakingRepair(REPAIR, storage);
    assert.deepEqual(readSpeakingRepair(storage), REPAIR);
    assert.ok(storage.getItem(SPEAKING_REPAIR_KEY));
  });

  it("clears the repair", () => {
    const storage = new MemoryStorage();
    saveSpeakingRepair(REPAIR, storage);
    clearSpeakingRepair(storage);
    assert.equal(readSpeakingRepair(storage), null);
  });

  it("ignores malformed storage instead of throwing", () => {
    const storage = new MemoryStorage();
    storage.setItem(SPEAKING_REPAIR_KEY, "not json");
    assert.equal(readSpeakingRepair(storage), null);
    storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify({ ...REPAIR, at: "yesterday" }));
    assert.equal(readSpeakingRepair(storage), null);
    storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify({ ...REPAIR, hanzi: "" }));
    assert.equal(readSpeakingRepair(storage), null);
  });

  it("normalises a legacy `#` exchange id on read", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SPEAKING_REPAIR_KEY,
      JSON.stringify({ ...REPAIR, exchangeId: "hsk1-u001#2" }),
    );
    assert.equal(readSpeakingRepair(storage)?.exchangeId, "hsk1-u001.2");
  });

  it("round-trips the typed marker and keeps older payloads without it", () => {
    const storage = new MemoryStorage();
    saveSpeakingRepair({ ...REPAIR, typed: false }, storage);
    assert.equal(readSpeakingRepair(storage)?.typed, false);
    saveSpeakingRepair({ ...REPAIR, typed: true }, storage);
    assert.equal(readSpeakingRepair(storage)?.typed, true);

    // An older payload has no field at all; parsing must not invent one.
    storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify(REPAIR));
    assert.equal(readSpeakingRepair(storage)?.typed, undefined);
  });

  it("drops tone numbers that are not tones", () => {
    const storage = new MemoryStorage();
    storage.setItem(
      SPEAKING_REPAIR_KEY,
      JSON.stringify({ ...REPAIR, tones: [0, 2, 5, "3", 4] }),
    );
    assert.deepEqual(readSpeakingRepair(storage)!.tones, [2, 4]);
  });

  it("does nothing without a browser store", () => {
    assert.equal(readSpeakingRepair(), null);
    assert.doesNotThrow(() => saveSpeakingRepair(REPAIR));
  });

  it("reports whether the repair was kept", () => {
    assert.equal(saveSpeakingRepair(REPAIR, new MemoryStorage()).saved, true);
    const blocked = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    } as unknown as Storage;
    assert.equal(saveSpeakingRepair(REPAIR, blocked).saved, false);
    assert.equal(saveSpeakingRepair(REPAIR).saved, false);
  });
});
