import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { fastItem, fastItems, fastMissing } from "./fast";
import { FAST_SEGMENTS, FAST_MIN_SECONDS, fastVerdict } from "./fast-shared";

/**
 * Tests for the syllable-count measurement.
 *
 * The answer key is the number of hanzi in each segment, so the things that can
 * go wrong are all in the text: an erhua 儿 that merges two syllables into one, a
 * segment with punctuation padding the count, a clip shorter than the milestone's
 * half minute, or a segment whose audio is missing.
 */
describe("fast-speech clips", () => {
  it("has a clip that carries the full item", () => {
    assert.deepEqual(fastMissing(), []);
    assert.ok(fastItems().length >= 1);
    for (const item of fastItems()) {
      assert.equal(item.segments.length, FAST_SEGMENTS);
      assert.ok(item.seconds !== null, `${item.id} has no recorded duration`);
      assert.ok(
        item.seconds! >= FAST_MIN_SECONDS,
        `${item.id} is ${Math.round(item.seconds!)}s, under ${FAST_MIN_SECONDS}s`,
      );
    }
  });

  it("keeps the one-character-one-syllable rule honest", () => {
    for (const item of fastItems()) {
      for (const segment of item.segments) {
        // 儿 would turn the preceding character and itself into one syllable, and
        // the key would be one too high. 两 reads liǎng but is sometimes 俩; the
        // segments simply avoid both rather than guessing.
        assert.ok(!segment.hanzi.includes("儿"), `${segment.id} has erhua`);
        assert.ok(!segment.hanzi.includes("俩"), `${segment.id} has 俩`);
        assert.ok(segment.syllables >= 8, `${segment.id} is only ${segment.syllables} syllables`);
        assert.ok(segment.syllables <= 40, `${segment.id} is ${segment.syllables} syllables`);
      }
    }
  });

  it("counts syllables from hanzi and not punctuation", () => {
    for (const item of fastItems()) {
      assert.equal(
        item.syllables,
        item.segments.reduce((total, segment) => total + segment.syllables, 0),
      );
      for (const segment of item.segments) {
        // A comma in the middle is a pause and is allowed; it must not be counted.
        const hanzi = [...segment.hanzi].filter((character) => /[\u4e00-\u9fff]/.test(character));
        assert.equal(segment.syllables, hanzi.length, `${segment.id} counts punctuation`);
      }
    }
  });

  it("ships audio for every segment", () => {
    for (const item of fastItems()) {
      for (const segment of item.segments) {
        const file = path.join(process.cwd(), "public", segment.audio.replace(/^\//, ""));
        assert.ok(fs.existsSync(file), `${segment.id} audio missing`);
        assert.ok(fs.statSync(file).size > 5_000, `${segment.id} audio is a stub`);
      }
    }
  });

  it("gives every segment a distinct id", () => {
    for (const item of fastItems()) {
      const ids = item.segments.map((segment) => segment.id);
      assert.equal(new Set(ids).size, ids.length);
    }
  });

  it("passes at 10% error, fails at 30%, leaves the middle", () => {
    assert.equal(fastVerdict(120, 0), "pass");
    assert.equal(fastVerdict(120, 12), "pass");
    assert.equal(fastVerdict(120, 13), "unjudged");
    assert.equal(fastVerdict(120, 35), "unjudged");
    assert.equal(fastVerdict(120, 36), "fail");
    assert.equal(fastVerdict(0, 0), "unjudged");
  });

  it("resolves by id and refuses an unknown one", () => {
    const first = fastItems()[0]!;
    assert.equal(fastItem(first.id)?.id, first.id);
    assert.equal(fastItem("fs-99"), null);
  });
});
