import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { splitSyllables } from "@/lib/content/pinyin";

const ROOT = process.cwd();
const vendor = JSON.parse(
  fs.readFileSync(path.join(ROOT, "content/vendor/neutral-tone.json"), "utf8"),
) as { words: Record<string, string> };
const words = JSON.parse(
  fs.readFileSync(path.join(ROOT, "content/generated/words.json"), "utf8"),
) as Array<{ hanzi: string; sense: number; pinyin: string; tones: number[] }>;

const byHanzi = new Map<string, typeof words>();
for (const word of words) {
  const list = byHanzi.get(word.hanzi) ?? [];
  list.push(word);
  byHanzi.set(word.hanzi, list);
}

const HAN = /\p{Script=Han}/u;

/**
 * The syllabus prints citation forms, so 谢谢 is listed as xiè xiè and taught
 * as xiè xie. Left alone, the card and the recording disagree and a beginner
 * copies the card. This file is the fix, and these checks keep it honest: a
 * correction may only silence a tone, never change which syllable was written.
 */
describe("neutral-tone corrections", () => {
  it("corrects only the tone, never the syllables", () => {
    for (const [hanzi, pinyin] of Object.entries(vendor.words)) {
      const hanCount = [...hanzi].filter((char) => HAN.test(char)).length;
      const syllables = splitSyllables(pinyin);
      assert.equal(
        syllables.length,
        hanCount,
        `${hanzi}: ${syllables.length} syllables for ${hanCount} characters`,
      );
      const neutral = syllables.filter((syllable) => /^[a-zü]+$/i.test(syllable));
      assert.equal(neutral.length, 1, `${hanzi}: exactly one syllable should lose its tone`);
    }
  });

  it("matches the word that is actually served", () => {
    for (const [hanzi, pinyin] of Object.entries(vendor.words)) {
      const entries = byHanzi.get(hanzi);
      assert.ok(entries, `${hanzi} is not in the spine`);
      assert.ok(
        entries.some((entry) => entry.pinyin === pinyin),
        `${hanzi} is served as ${entries.map((e) => e.pinyin).join(" / ")}, not ${pinyin}`,
      );
      const served = entries.find((entry) => entry.pinyin === pinyin);
      assert.ok(served);
      assert.equal(served.tones.length, splitSyllables(pinyin).length);
      assert.ok(served.tones.includes(0), `${hanzi}: no neutral tone in ${served.tones.join(",")}`);
    }
  });

  it("fixes the words a beginner meets first", () => {
    // The three the old card got wrong on day one.
    assert.equal(byHanzi.get("谢谢")?.[0]?.pinyin, "xiè xie");
    assert.equal(byHanzi.get("对不起")?.[0]?.pinyin, "duì bu qǐ");
    assert.equal(byHanzi.get("没关系")?.[0]?.pinyin, "méi guān xi");
    assert.equal(byHanzi.get("学生")?.[0]?.pinyin, "xué sheng");
    assert.equal(byHanzi.get("朋友")?.[0]?.pinyin, "péng you");
  });
});
