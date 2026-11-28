import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  decomposeCoverage,
  generateDecompose,
  generateRead,
  readCoverage,
  shortGloss,
} from "@/lib/drills/script";

describe("short glosses", () => {
  it("reduces a dictionary line to the first usable sense", () => {
    assert.equal(shortGloss("of; ~'s (possessive particle)"), "of");
    assert.equal(shortGloss("to be (followed by substantives only); correct"), "to be");
    assert.equal(shortGloss("you (informal, as opposed to courteous 您[nin2])"), "you");
    assert.equal(shortGloss("river (CL:條|条[tiao2],道[dao4])"), "river");
  });

  it("returns nothing rather than a fragment", () => {
    assert.equal(shortGloss(""), "");
    assert.equal(shortGloss("   "), "");
    assert.equal(shortGloss("(only a note)"), "");
    assert.equal(shortGloss("[pin1 yin1]"), "");
  });
});

describe("reading items", () => {
  it("generates a full set with four usable sense options", () => {
    const items = generateRead({ band: 1, seed: 1 });
    assert.equal(items.length, 20);
    for (const item of items) {
      assert.equal(new Set(item.glossOptions).size, 4, `${item.hanzi} has duplicate options`);
      assert.equal(item.glossOptions[item.glossIndex], item.gloss);
    }
  });

  it("asks for a character from the band that was chosen, not every band below it", () => {
    for (const item of generateRead({ band: 1, seed: 1 })) {
      assert.equal(item.band, 1, `${item.hanzi} is band ${item.band}`);
    }
    // A higher band must not hand back the top of the frequency list again,
    // which is what a "band and below" pool did.
    const high = generateRead({ band: 6, seed: 1 });
    const low = generateRead({ band: 1, seed: 1 });
    assert.equal(
      high.filter((item) => low.some((other) => other.hanzi === item.hanzi)).length,
      0,
      "band 6 repeated band 1's characters",
    );
  });

  it("always accepts the canonical reading, and the attested alternates", () => {
    const items = generateRead({ band: 1, seed: 1 });
    for (const item of items) assert.ok(item.readings.includes(item.pinyin));
    // 了 is asked as liǎo but is le in 为了; both must count.
    const le = items.find((item) => item.hanzi === "了");
    if (le) assert.ok(le.readings.length >= 2, "了 should accept more than one reading");
  });

  it("does not accept a reduced tone variant as a free pass", () => {
    // 是 turns up once as neutral shi against 24 shì; accepting that would let a
    // learner pass the reading question without ever typing a tone.
    const shi = generateRead({ band: 1, count: 20, seed: 1 }).find((item) => item.hanzi === "是");
    if (shi) assert.deepEqual(shi.readings, ["shì"]);
  });

  it("walks frequency order instead of redrawing it", () => {
    const first = generateRead({ band: 1, seed: 1 });
    const second = generateRead({ band: 1, seed: 2 });
    const overlap = first.filter((item) => second.some((other) => other.hanzi === item.hanzi));
    assert.equal(overlap.length, 0, "consecutive sets should cover different characters");
  });

  it("is deterministic for a seed", () => {
    assert.deepEqual(generateRead({ band: 3, seed: 7 }), generateRead({ band: 3, seed: 7 }));
  });

  it("reports a pool that can support the milestone", () => {
    const coverage = readCoverage(1);
    assert.ok(coverage.pool >= 100, `HSK 1 offers only ${coverage.pool} characters`);
    assert.equal(coverage.maxItems, 20);
  });
});

describe("decomposition items", () => {
  const items = generateDecompose({ seed: 1 });

  it("generates a full set from bands beyond the first hundred characters", () => {
    assert.equal(items.length, 20);
    for (const item of items) {
      assert.ok(item.band >= 3 && item.band <= 6, `${item.hanzi} is band ${item.band}`);
    }
  });

  it("asks for a part that is actually in the character", () => {
    for (const item of items) {
      assert.ok(item.meaning, `${item.hanzi} has no meaning question`);
      const parts = item.components.map((component) => component.glyph);
      assert.ok(parts.includes(item.meaning!.answer), `${item.meaning!.answer} is not in ${item.hanzi}`);
      assert.equal(item.meaning!.options[item.meaning!.index], item.meaning!.answer);
      assert.equal(new Set(item.meaning!.options).size, 4);
    }
  });

  it("names the meaning part rather than describing it", () => {
    for (const item of items) {
      assert.ok(item.meaning!.answerMeaning.length > 0);
      assert.notEqual(item.meaning!.answerMeaning, "a meaning component");
    }
  });

  it("only asks the sound question when the cue predicts the reading", () => {
    for (const item of items) {
      if (item.sound === null) continue;
      assert.ok(["exact", "syllable"].includes(item.sound.cue), `${item.hanzi} cue ${item.sound.cue}`);
      assert.ok(item.components.some((component) => component.glyph === item.sound!.answer));
      assert.equal(new Set(item.sound.options).size, 4);
    }
  });

  it("never offers another component of the same character as a distractor", () => {
    for (const item of items) {
      const own = new Set(item.components.map((component) => component.glyph));
      for (const glyph of item.meaning!.options) {
        if (glyph === item.meaning!.answer) continue;
        assert.ok(!own.has(glyph), `${glyph} is also a component of ${item.hanzi}`);
      }
    }
  });

  it("is deterministic and reports its pool", () => {
    assert.deepEqual(generateDecompose({ seed: 4 }), generateDecompose({ seed: 4 }));
    const coverage = decomposeCoverage();
    assert.ok(coverage.pool >= 20);
    assert.ok(coverage.withSound > 0);
    assert.ok(coverage.withSound < coverage.pool, "most characters have no predictive sound cue");
  });
});
