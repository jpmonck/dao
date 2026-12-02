import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BAND1_SYLLABUS } from "./syllabus-band1";

import words from "@/content/generated/words.json";
import grammar from "@/content/generated/grammar.json";

interface WordRow {
  hanzi: string;
  band: number;
}
interface GrammarRow {
  id: string;
  band: number;
}

const band1Words = (words as WordRow[]).filter((word) => word.band === 1);
const band1Grammar = (grammar as GrammarRow[]).filter((point) => point.band === 1);

describe("the authored HSK 1 syllabus", () => {
  it("is twenty units in the order the spine expects", () => {
    assert.equal(BAND1_SYLLABUS.length, 20);
    BAND1_SYLLABUS.forEach((unit, index) => {
      assert.equal(unit.id, `hsk1-u${String(index + 1).padStart(3, "0")}`);
    });
  });

  it("gives every unit a lesson-sized set, with no repeats", () => {
    // Sizes come from the syllabus rather than a fixed chunk, because a unit is
    // built around a scene: fourteen words that make one conversation beat beat
    // fifteen that make none. The range is the guard, not an exact count.
    //
    // It is 10–20 rather than 12–18 because two units are shaped by pointing:
    // unit 2 now carries 这, 个, 这个 and 那个 beside its greetings (unit 3's
    // price question opens with 这个手机多少钱, so the compound cannot wait for
    // unit 16), and unit 16's own set is the plural and question forms — 这些,
    // 那些, 哪, 哪个, 哪里, 哪些, 那里, 谁, 有的, 有些. Ten function words that
    // make one lesson are a lesson; the guard is here to catch a unit that
    // swallowed a topic, not to pad a set to an arbitrary size.
    for (const unit of BAND1_SYLLABUS) {
      assert.ok(
        unit.words.length >= 10 && unit.words.length <= 20,
        `${unit.id} has ${unit.words.length} words`,
      );
      assert.equal(
        new Set(unit.words).size,
        unit.words.length,
        `${unit.id} repeats a word`,
      );
    }
  });

  it("covers every band-1 word exactly once", () => {
    const taught = BAND1_SYLLABUS.flatMap((unit) => unit.words);
    const missing = band1Words.map((word) => word.hanzi).filter((hanzi) => !taught.includes(hanzi));
    const invented = taught.filter((hanzi) => !band1Words.some((word) => word.hanzi === hanzi));
    const duplicated = taught.filter((hanzi, index) => taught.indexOf(hanzi) !== index);
    assert.deepEqual(missing, [], `not in the syllabus: ${missing.join(" ")}`);
    assert.deepEqual(invented, [], `not in HSK 1: ${invented.join(" ")}`);
    assert.deepEqual([...new Set(duplicated)], [], `placed twice: ${duplicated.join(" ")}`);
  });

  it("covers every band-1 grammar point exactly once", () => {
    const taught = BAND1_SYLLABUS.flatMap((unit) => unit.grammar);
    const known = new Set(band1Grammar.map((point) => point.id));
    const unknown = taught.filter((id) => !known.has(id));
    const missing = [...known].filter((id) => !taught.includes(id));
    const duplicated = taught.filter((id, index) => taught.indexOf(id) !== index);
    assert.deepEqual(unknown, [], `not a band-1 point: ${unknown.join(" ")}`);
    assert.deepEqual(missing, [], `never taught: ${missing.join(" ")}`);
    assert.deepEqual([...new Set(duplicated)], [], `taught twice: ${duplicated.join(" ")}`);
  });

  it("teaches the words a first sentence needs before unit 8", () => {
    // The regression this file exists to prevent. Alphabetical chunking put 我 in
    // unit 15 and 是 in unit 13, so a beginner could not say "I am" for weeks.
    const early = new Set(BAND1_SYLLABUS.slice(0, 8).flatMap((unit) => unit.words));
    for (const word of ["我", "你", "他", "她", "是", "不", "吗", "很", "好", "名字", "叫", "什么", "有"]) {
      assert.ok(early.has(word), `${word} is not taught in the first eight units`);
    }
  });

  it("opens with a greeting unit that can be used on day one", () => {
    const first = BAND1_SYLLABUS[0]!;
    for (const word of ["你好", "我", "叫", "什么", "再见"]) {
      assert.ok(first.words.includes(word), `unit 1 should contain ${word}`);
    }
    // Nothing a beginner cannot use in the first ten minutes.
    for (const word of ["百", "半", "病", "杯子", "包子"]) {
      assert.ok(!first.words.includes(word), `${word} does not belong in the first lesson`);
    }
  });
});
