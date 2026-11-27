import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { splitReading, bestCue, measurePhoneticCues } from "../../scripts/measure-phonetic-cues";

describe("phonetic cue measurement", () => {
  it("splits a character into a toneless base and a tone number", () => {
    assert.deepEqual(splitReading("请"), { base: "qing", tone: 3 });
    assert.deepEqual(splitReading("青"), { base: "qing", tone: 1 });
    assert.equal(splitReading(""), null);
  });

  it("ranks an exact reading above a same-syllable reading", () => {
    const target = { base: "qing", tone: 1 };
    assert.equal(bestCue(target, [{ base: "qing", tone: 1 }]), "exact");
    assert.equal(bestCue(target, [{ base: "qing", tone: 3 }]), "syllable");
    assert.equal(bestCue(target, [{ base: "qiang", tone: 1 }]), "initial");
    assert.equal(bestCue(target, [{ base: "ming", tone: 2 }]), "final");
    assert.equal(bestCue(target, []), "none");
  });

  it("does not treat y and w as initials", () => {
    // 语 yǔ and 吾 wú do not share a consonant; both are zero-initial.
    assert.equal(bestCue({ base: "yu", tone: 3 }, [{ base: "wu", tone: 2 }]), "none");
  });

  it("measures the real spine and stays in a plausible range", () => {
    const report = measurePhoneticCues();
    const total = report.rows.length;
    assert.ok(total > 3000, `expected the full spine, got ${total}`);
    const strong = report.totals.exact + report.totals.syllable;
    const share = strong / total;
    // Independent measurement of ~9,000 characters puts strong clues near 36%.
    // Anything wildly outside this band means the decomposition parser broke.
    assert.ok(share > 0.2 && share < 0.45, `strong-clue share was ${share}`);
  });

  it("improves at higher bands, where characters are more systematic", () => {
    const report = measurePhoneticCues();
    const share = (band: number) => {
      const row = report.byBand.find((entry) => entry.band === band);
      assert.ok(row);
      return (row.totals.exact + row.totals.syllable) / row.total;
    };
    assert.ok(share(7) > share(1));
  });
});
