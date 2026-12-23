import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The dialogue reader prints the pinyin line under every turn, so a wrong
 * reading is a wrong answer shown with full confidence.
 *
 * Polyphonic characters are where that happens: 只 is zhī in 一只猫 and zhǐ in
 * 只看钱; 得 is de in 睡得晚 and dé in 值得; 地 is de in 详细地谈 and dì in 地铁;
 * 还 is huán in 还钱 and hái in 还有. The authored dialogues are mostly right,
 * and these are the exact slips that were found and fixed on 2026-12-23. Each
 * rule below pairs a character with the context that decides its reading, so
 * the cheap-to-miss mistakes cannot return.
 */

const BANDS = [1, 2, 3, 4, 5, 6, 7];

interface Turn {
  hanzi: string;
  pinyin: string;
}

interface Dialogue {
  unitId: string;
  turns: Turn[];
}

function turns(): Array<{ unitId: string; turn: Turn }> {
  const out: Array<{ unitId: string; turn: Turn }> = [];
  for (const band of BANDS) {
    const path = join(process.cwd(), "content", "dialogues", `hsk${band}.json`);
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { dialogues: Dialogue[] };
    for (const dialogue of parsed.dialogues) {
      for (const turn of dialogue.turns) out.push({ unitId: dialogue.unitId, turn });
    }
  }
  return out;
}

/** Hanzi characters without punctuation, aligned with one pinyin syllable each. */
function align(turn: Turn): Array<{ char: string; syllable: string; index: number }> {
  const chars = [...turn.hanzi].filter((c) => /[\u4e00-\u9fff]/.test(c));
  const syllables = turn.pinyin
    .split(/\s+/)
    .flatMap((token) => token.split(/[，。？！、：；""''（）《》…—·,.?!;:()]/))
    .filter(Boolean);
  if (syllables.length !== chars.length) return [];
  return chars.map((char, index) => ({ char, syllable: syllables[index]!.toLowerCase(), index }));
}

describe("dialogue pinyin", () => {
  it("gives every Chinese character exactly one pinyin syllable", () => {
    const bad: string[] = [];
    for (const { unitId, turn } of turns()) {
      if (align(turn).length === 0) bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
    }
    assert.deepEqual(bad, [], "pinyin syllable count does not match hanzi count");
  });

  it("reads 只 as zhǐ before a verb or adverb", () => {
    const followers = /[有是要能会看听用说做想敢求好算给作录提免招拍针砍请认公开]/;
    const bad: string[] = [];
    for (const { unitId, turn } of turns()) {
      const a = align(turn);
      for (const { char, syllable, index } of a) {
        if (char === "只" && syllable === "zhī" && a[index + 1] && followers.test(a[index + 1]!.char)) {
          bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
        }
      }
    }
    assert.deepEqual(bad, []);
  });

  it("reads 得 as de in a degree or potential complement", () => {
    const complements = /[很太真好快慢多少早晚不怎及时回来上下出起过像]/;
    const bad: string[] = [];
    for (const { unitId, turn } of turns()) {
      const a = align(turn);
      for (const { char, syllable, index } of a) {
        if (char === "得" && syllable === "dé" && a[index + 1] && complements.test(a[index + 1]!.char)) {
          bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
        }
      }
    }
    assert.deepEqual(bad, [], "得 in a complement is de, not dé");
  });

  it("reads adverbial 地 as de", () => {
    // The preceding character narrows this to a description + 地 + verb, so a
    // noun like 外地看看 or 本地采购 is not mistaken for the particle.
    const adverbLike = /[兴细慢真力静停声情快紧轻悄默安认积极热]/;
    const verbAfter = /[谈笑说走跑看想做听写讲问]/;
    const bad: string[] = [];
    for (const { unitId, turn } of turns()) {
      const a = align(turn);
      for (const { char, syllable, index } of a) {
        if (char !== "地" || syllable !== "dì") continue;
        const prev = a[index - 1]?.char ?? "";
        const next = a[index + 1]?.char ?? "";
        if (adverbLike.test(prev) && verbAfter.test(next)) {
          bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
        }
      }
    }
    assert.deepEqual(bad, [], "地 before a verb is the adverbial particle, de");
  });

  it("reads 睡不着 as zháo and 还钱 as huán", () => {
    const bad: string[] = [];
    for (const { unitId, turn } of turns()) {
      const a = align(turn);
      for (const { char, syllable, index } of a) {
        const next = a[index + 1]?.char ?? "";
        const prev = a[index - 1]?.char ?? "";
        const beforePrev = a[index - 2]?.char ?? "";
        if (char === "着" && syllable === "zhe" && beforePrev === "睡" && prev === "不") {
          bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
        }
        if (char === "还" && syllable === "hái" && /[钱贷款完给债]/.test(next)) {
          bad.push(`${unitId} :: ${turn.hanzi} :: ${turn.pinyin}`);
        }
      }
    }
    assert.deepEqual(bad, [], "睡不着 is zháo; 还钱, 还贷 and 还完 are huán");
  });
});
