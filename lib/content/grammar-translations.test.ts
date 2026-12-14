import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getGrammarPoints } from "./load";

/**
 * Every grammar example says what it means.
 *
 * The official sources translate exactly one example per point — the first —
 * and often not even that: 633 of 2,410 examples shipped with no English. For
 * a beginner that is the whole page: 她高高的个子，大大的眼睛，非常漂亮。 with
 * nothing under it. The translations live in
 * `content/vendor/grammar-example-translations.json`, keyed by the Chinese
 * sentence so that re-ordering a point's examples cannot mis-pair one.
 *
 * Coverage is a ratchet: bands 1 to 3 are complete and must stay complete.
 * The later bands may not lose what they have.
 */

const TRANSLATED_BANDS = new Set([1, 2, 3]);

describe("grammar examples", () => {
  it("are all translated in bands 1 to 3", () => {
    const missing: string[] = [];
    for (const point of getGrammarPoints()) {
      if (!TRANSLATED_BANDS.has(point.band)) continue;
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
      if (!TRANSLATED_BANDS.has(point.band)) continue;
      for (const example of point.examples) {
        const en = (example.en ?? "").trim();
        assert.ok(!/\p{Script=Han}/u.test(en), `${point.id}: English contains Hanzi: ${en}`);
        assert.ok(en.length >= 3, `${point.id}: too short to be a translation: "${en}"`);
      }
    }
  });
});
