import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_SAMPLES,
  formatMillis,
  latencyLine,
  latencySummary,
  readLatencySamples,
  recordLatencySample,
  type LatencySample,
} from "./latency";
import { createReplyStream, percentile, sseFrame } from "./stream";

function memoryStore(): Storage {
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

function sample(at: string, firstTokenMs: number, source: "authored" | "model" = "model"): LatencySample {
  return { at, firstTokenMs, totalMs: firstTokenMs + 50, source };
}

describe("incremental reply extraction", () => {
  it("emits only the sentence, never the JSON around it", () => {
    const stream = createReplyStream();
    let seen = "";
    for (const chunk of ['{"reply"', ': "你', "好", '"}']) {
      seen += stream.push(chunk);
    }
    assert.equal(seen, "你好");
    assert.equal(stream.text(), "你好");
    assert.equal(stream.closed(), true);
  });

  it("holds a split escape instead of guessing a glyph", () => {
    const stream = createReplyStream();
    // "a" is complete and safe to emit; the dangling backslash is not.
    assert.equal(stream.push('{"reply":"a\\'), "a");
    assert.equal(stream.text(), "a");
    // The escape completes on the next chunk; `\u` is not decoded, so the walk
    // stops rather than emitting a character nobody asked for.
    assert.equal(stream.push("u4f60"), "");
    assert.equal(stream.text(), "a");
  });

  it("ignores everything before the reply key", () => {
    const stream = createReplyStream();
    assert.equal(stream.push("Sure! Here you go:\n"), "");
    assert.equal(stream.push('{"reply":"好"}'), "好");
  });

  it("stops at the closing quote and ignores a trailing wrapper", () => {
    const stream = createReplyStream();
    assert.equal(stream.push('{"reply":"好"} ```'), "好");
    assert.equal(stream.push(" more"), "");
  });
});

describe("percentiles", () => {
  it("returns null for no samples rather than zero", () => {
    assert.equal(percentile([], 95), null);
  });

  it("uses nearest-rank, which never invents a value between samples", () => {
    // 20 samples: p95 is the 19th smallest, p50 is the 10th.
    const values = Array.from({ length: 20 }, (_, index) => (index + 1) * 10);
    assert.equal(percentile(values, 50), 100);
    assert.equal(percentile(values, 95), 190);
    assert.equal(percentile([420], 95), 420);
  });
});

describe("SSE framing", () => {
  it("is one data line per frame, because SSE splits on newlines", () => {
    const frame = sseFrame("delta", { text: "你好" });
    assert.equal(frame, 'event: delta\ndata: {"text":"你好"}\n\n');
    assert.equal(frame.trimEnd().split("\n").length, 2);
  });
});

describe("first-token samples", () => {
  it("summarises a device's own history and says how large the sample is", () => {
    const samples = [
      sample("2026-12-01T09:00:00.000Z", 400),
      sample("2026-12-01T09:05:00.000Z", 600),
      sample("2026-12-01T09:10:00.000Z", 900),
      sample("2026-12-01T09:15:00.000Z", 1200),
    ];
    const summary = latencySummary(samples);
    assert.equal(summary.count, 4);
    assert.equal(summary.p95, 1200);
    assert.equal(summary.worst, 1200);
    assert.equal(latencyLine(summary), "First response p95: 1.2 s across 4 turns on this device.");
  });

  it("reports nothing rather than a zero when there is no history", () => {
    assert.equal(latencyLine(latencySummary([])), null);
    assert.equal(formatMillis(null), null);
  });

  it("keeps one measurement per turn even if a frame is replayed", () => {
    const store = memoryStore();
    recordLatencySample(sample("2026-12-01T09:00:00.000Z", 500), store);
    recordLatencySample(sample("2026-12-01T09:00:00.000Z", 500), store);
    assert.equal(readLatencySamples(store).length, 1);
  });

  it("trims to the bound rather than growing forever", () => {
    const store = memoryStore();
    for (let index = 0; index < MAX_SAMPLES + 15; index += 1) {
      const at = new Date(Date.UTC(2026, 11, 1, 9, index)).toISOString();
      recordLatencySample(sample(at, 300 + index), store);
    }
    const kept = readLatencySamples(store);
    assert.equal(kept.length, MAX_SAMPLES);
    // The newest survive: the oldest 15 fall off.
    assert.equal(kept[0]!.firstTokenMs, 300 + 15);
  });

  it("drops a sample it cannot parse instead of trusting the array", () => {
    const store = memoryStore();
    store.setItem(
      "dao.speaking.latency.v1",
      JSON.stringify([
        { at: "2026-12-01T09:00:00.000Z", firstTokenMs: 400, totalMs: 500, source: "model" },
        { at: "not-a-date", firstTokenMs: 400, totalMs: 500, source: "model" },
        { at: "2026-12-01T09:02:00.000Z", firstTokenMs: -1, totalMs: 500, source: "model" },
        { at: "2026-12-01T09:03:00.000Z", firstTokenMs: 400, totalMs: 500, source: "guess" },
      ]),
    );
    assert.equal(readLatencySamples(store).length, 1);
  });

  it("survives storage that refuses to keep anything", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    } as unknown as Storage;
    const write = recordLatencySample(sample("2026-12-01T09:00:00.000Z", 400), broken);
    assert.equal(write.saved, false);
    assert.equal(write.samples.length, 1);
    assert.deepEqual(readLatencySamples(broken), []);
  });
});
