import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  PRESERVED_ON_CLEAR,
  clearLocalData,
  describeLocalData,
  exportFilename,
  exportLocalData,
  isLocalKey,
  listLocalKeys,
  summarizeLocalData,
} from "./local-data";

/** A Storage stand-in that honours `length`/`key(i)` the way a browser does. */
function memoryStorage(initial?: Record<string, string>) {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
    /** Test-only: the raw map, so assertions can look past the Storage shape. */
    snapshot: () => Object.fromEntries(data),
  } as unknown as Storage & { snapshot: () => Record<string, string> };
}

function raw(storage: Storage) {
  return (storage as unknown as { snapshot: () => Record<string, string> }).snapshot();
}

const FIXTURE = {
  "dao.units.v1": '{"u1":"2026-01-01"}',
  "dao.review.v1": "[]",
  "dao:tutor-attempts:v1": "{}",
  "dao.theme.v1": "dark",
  "sb-project-auth-token": "secret-session",
  "unrelated": "keep me",
};

describe("local data is scoped to Dao", () => {
  it("recognises both namespaces and nothing else", () => {
    assert.equal(isLocalKey("dao.units.v1"), true);
    assert.equal(isLocalKey("dao:tutor-attempts:v1"), true);
    assert.equal(isLocalKey("sb-project-auth-token"), false);
    assert.equal(isLocalKey("unrelated"), false);
    assert.equal(isLocalKey("daoish"), false);
  });

  it("lists only dao keys, sorted, without duplicates", () => {
    const storage = memoryStorage(FIXTURE);
    assert.deepEqual(listLocalKeys(storage), [
      "dao.review.v1",
      "dao.theme.v1",
      "dao.units.v1",
      "dao:tutor-attempts:v1",
    ]);
  });

  it("reports nothing when storage is unavailable", () => {
    assert.deepEqual(listLocalKeys(null as unknown as Storage), []);
    assert.deepEqual(summarizeLocalData(null as unknown as Storage), { entries: [], bytes: 0 });
  });
});

describe("the summary is honest", () => {
  it("counts stored characters per key", () => {
    const storage = memoryStorage(FIXTURE);
    const summary = summarizeLocalData(storage);
    assert.equal(summary.entries.length, 4);
    assert.equal(summary.bytes, 19 + 2 + 2 + 4);
    assert.equal(summary.entries[0]!.key, "dao.review.v1");
  });

  it("says so when there is nothing to show", () => {
    assert.equal(describeLocalData({ entries: [], bytes: 0 }), "Nothing saved on this device yet");
  });

  it("counts keys and scales to kilobytes", () => {
    assert.equal(
      describeLocalData({ entries: [{ key: "dao.units.v1", bytes: 20 }], bytes: 20 }),
      "1 saved entry · 20 characters",
    );
    assert.equal(
      describeLocalData({
        entries: [
          { key: "dao.units.v1", bytes: 2048 },
          { key: "dao.review.v1", bytes: 2048 },
        ],
        bytes: 4096,
      }),
      "2 saved entries · 4 kB",
    );
  });
});

describe("export is a backup, not a cleanup", () => {
  it("copies every dao value verbatim and nothing else", () => {
    const storage = memoryStorage(FIXTURE);
    const dump = exportLocalData("2026-03-04T05:06:07.000Z", storage);

    assert.equal(dump.format, "dao-local-data");
    assert.equal(dump.version, 1);
    assert.equal(dump.exportedAt, "2026-03-04T05:06:07.000Z");
    assert.deepEqual(Object.keys(dump.data), [
      "dao.review.v1",
      "dao.theme.v1",
      "dao.units.v1",
      "dao:tutor-attempts:v1",
    ]);
    assert.equal(dump.data["dao.theme.v1"], "dark");
    assert.equal("sb-project-auth-token" in dump.data, false);
    assert.equal("unrelated" in dump.data, false);
  });

  it("keeps a corrupt value exactly as the browser holds it", () => {
    const storage = memoryStorage({ "dao.review.v1": "{not json" });
    assert.equal(exportLocalData("2026-03-04T00:00:00.000Z", storage).data["dao.review.v1"], "{not json");
  });

  it("still produces a valid document with no data", () => {
    const dump = exportLocalData("2026-03-04T00:00:00.000Z", memoryStorage());
    assert.deepEqual(dump.data, {});
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(dump)));
  });

  it("names the file by date and time", () => {
    assert.equal(
      exportFilename("2026-03-04T05:06:07.000Z"),
      "dao-progress-2026-03-04-20260304050607.json",
    );
    assert.equal(exportFilename("nonsense"), "dao-progress-export.json");
  });
});

describe("clearing is verified", () => {
  it("removes progress but keeps the theme and the session", () => {
    const storage = memoryStorage(FIXTURE);
    const result = clearLocalData(storage);

    assert.equal(result.removed, 3);
    assert.deepEqual(result.kept, ["dao.theme.v1"]);
    assert.deepEqual(result.failed, []);
    assert.deepEqual(raw(storage), {
      "dao.theme.v1": "dark",
      "sb-project-auth-token": "secret-session",
      "unrelated": "keep me",
    });
  });

  it("preserves exactly the documented preference list", () => {
    assert.deepEqual([...PRESERVED_ON_CLEAR], ["dao.theme.v1"]);
    const storage = memoryStorage({ "dao.theme.v1": "light" });
    assert.equal(clearLocalData(storage).removed, 0);
    assert.deepEqual(raw(storage), { "dao.theme.v1": "light" });
  });

  it("reports a key the browser refuses to delete instead of claiming success", () => {
    const data = new Map(Object.entries({ "dao.units.v1": "x", "dao.review.v1": "[]" }));
    const stubborn = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => {
        if (key === "dao.units.v1") throw new Error("SecurityError");
        data.delete(key);
      },
      clear: () => data.clear(),
      key: (index: number) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    } as unknown as Storage;

    const result = clearLocalData(stubborn);
    assert.equal(result.removed, 1);
    assert.deepEqual(result.failed, ["dao.units.v1"]);
    assert.equal(data.has("dao.units.v1"), true);
  });

  it("does nothing and says nothing when storage is missing", () => {
    assert.deepEqual(clearLocalData(null as unknown as Storage), { removed: 0, kept: [], failed: [] });
  });
});
