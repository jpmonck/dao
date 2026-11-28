import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadPinyinReader } from "./pinyin-reader";

/**
 * The reader is loaded lazily, so a broken dynamic import would not fail the
 * build — it would silently render Chinese without pinyin, which looks like a
 * missing feature rather than a bug. These tests exercise the real module.
 */
describe("pinyin reader", () => {
  it("resolves to a reader that produces tone-marked readings", async () => {
    const read = await loadPinyinReader();
    assert.ok(read, "the dictionary failed to load");
    assert.equal(read!("你"), "nǐ");
    assert.equal(read!("好"), "hǎo");
  });

  it("handles characters with more than one reading", async () => {
    const read = await loadPinyinReader();
    assert.ok(read);
    // 行 is xíng or háng depending on context; a single-character read must
    // still return one of them rather than throw or return empty.
    assert.match(read!("行"), /^(xíng|háng)$/);
  });

  it("returns empty rather than throwing on something unreadable", async () => {
    const read = await loadPinyinReader();
    assert.ok(read);
    assert.equal(read!(""), "");
    assert.equal(read!("，"), "，");
    // `pinyin-pro` passes non-Chinese through unchanged. The component only
    // calls the reader for Han characters, so the contract here is "never
    // throws", not "returns empty".
    assert.equal(read!("A"), "A");
  });

  it("shares one module promise across callers", async () => {
    // A page renders many spans; each one calling this must not start a
    // download. Identity is the observable proof.
    const [a, b] = await Promise.all([loadPinyinReader(), loadPinyinReader()]);
    assert.ok(a && b);
    assert.equal(a, b);
  });
});
