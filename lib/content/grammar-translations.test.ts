import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getGrammarPoints } from "./load";

/**
 * Every grammar example says what it means, and every example is a sentence.
 *
 * The official sources translate exactly one example per point — the first —
 * and often not even that: 633 of 2,410 examples shipped with no English. For
 * a beginner that is the whole page: 她高高的个子，大大的眼睛，非常漂亮。 with
 * nothing under it. The translations live in
 * `content/vendor/grammar-example-translations.json`, keyed by the Chinese
 * sentence so that re-ordering a point's examples cannot mis-pair one.
 *
 * Both properties are ratchets. Coverage is complete and must stay complete;
 * and no example may be the tail end of the sentence before it, which is what
 * the spreadsheet wraps used to produce.
 */

describe("grammar examples", () => {
  it("are all translated, in every band", () => {
    const missing: string[] = [];
    for (const point of getGrammarPoints()) {
      for (const example of point.examples) {
        if (!example.en?.trim()) missing.push(`${point.id} ${point.band} :: ${example.zh}`);
      }
    }
    assert.deepEqual(missing, [], `untranslated: ${missing.slice(0, 5).join(" | ")}`);
  });

  it("never print the syllabus's own sense numbers inside a sentence", () => {
    // The official list disambiguates homographs in the title — 呢1, 呢2, 呢3 —
    // and the marker leaked into the examples: 她正在学习呢1。 was a sentence a
    // learner was asked to read aloud. Numbers that are part of the sentence
    // (2022年, 304路, 3万) are untouched because only the point's own marked
    // forms are checked.
    const leaked: string[] = [];
    for (const point of getGrammarPoints()) {
      const markers = point.title.match(/\p{Script=Han}\d+/gu) ?? [];
      for (const example of point.examples) {
        for (const marker of markers) {
          if (example.zh.includes(marker)) leaked.push(`${point.id} :: ${example.zh}`);
        }
      }
    }
    assert.deepEqual(leaked, []);
  });

  it("carries English that is not a restatement of the characters", () => {
    // A gloss that repeats the pinyin or the hanzi is not a translation. This
    // catches the failure the build can otherwise produce: a drafted English
    // line pasted onto the wrong sentence.
    for (const point of getGrammarPoints()) {
      for (const example of point.examples) {
        const en = (example.en ?? "").trim();
        assert.ok(!/\p{Script=Han}/u.test(en), `${point.id}: English contains Hanzi: ${en}`);
        assert.ok(en.length >= 3, `${point.id}: too short to be a translation: "${en}"`);
      }
    }
  });

  it("keeps every example a whole sentence, not the tail of the one before it", () => {
    // The syllabus's Examples cell is hard-wrapped to fit a spreadsheet column:
    // 按说，以方平的能力…毅然选 / 择回乡工作。 Read line by line, the second half
    // became its own "example" and the audio read it aloud that way. The
    // longest bare enumeration in the source (一个、两百、五十八 …) is 31
    // characters, and every wrapped fragment is 35 or more, so a long example
    // that stops without terminal punctuation is a wrap that got away.
    const truncated: string[] = [];
    for (const point of getGrammarPoints()) {
      for (const example of point.examples) {
        const zh = example.zh.trim();
        if (zh.length < 32) continue;
        if (/[。？！…]$|[）”』」]$/.test(zh)) continue;
        truncated.push(`${point.id} :: ${zh}`);
      }
    }
    assert.deepEqual(truncated, [], `example stops mid-sentence: ${truncated.slice(0, 3).join(" | ")}`);
  });

  it("carries no corpus markup in text a learner has to read", () => {
    // 甘草i于亚欧大陆…甘草i具有 was a dictionary entry's instance markers, and
    // Øi marked a null slot. Neither is Chinese; both were read aloud.
    const marked: string[] = [];
    for (const point of getGrammarPoints()) {
      for (const example of point.examples) {
        // 【】 marks an omitted subject in the syllabus's corpus notes and runs of
        // ___ are fill-in-the-blank placeholders. A learner should read a
        // sentence, not a worksheet with the answer missing.
        if (
          /[Øø]|[\u4e00-\u9fff][a-z]\p{Script=Han}|【|】|_{2,}/u.test(example.zh) ||
          /【|】|_{2,}/.test(example.en ?? "")
        ) {
          marked.push(`${point.id} :: ${example.zh}`);
        }
      }
    }
    assert.deepEqual(marked, []);
  });
});
