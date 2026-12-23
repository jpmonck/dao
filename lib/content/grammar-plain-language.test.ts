import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getGrammarPoints } from "./load";

/**
 * Grammar cards are read by beginners, not by linguists.
 *
 * The official English glossary labels its own categories "Aspect" and
 * "Multi-clause sentences" and writes explanations like "the aspect particle
 * 了". That is accurate and still foreign to someone who has never studied
 * grammar. Every learner-facing field — title, pattern, explanation, filter
 * label — is scanned here for terminology that describes the grammar rather
 * than what the sentence does.
 *
 * The fix for a hit is a plain rewrite of the card, not a softer word for the
 * test. A learner who wants the linguistic name can look it up later; the
 * lesson should first say what the Chinese is doing.
 */

const JARGON =
  /\b(clause|clauses|predicate|complement|complements|nominal|verbal|aspect|particle|particles|adverb|adverbs|copular|conjunction|conjunctions|preposition|prepositions|suffix|suffixes|prefix|prefixes|classifier|classifiers|literary|ellipsis|pivotal|imperative|attributive|adverbial|adverbials|modifier|modifiers|morpheme|interjection|interjections|reduplication|disposal|ordinal|ordinals|superlative|colloquial|dismissive|possessive|transitive|intransitive|auxiliary|locative|directional|serial|topical|elliptical|determiner|numeral|register|emphatic|negation|appositive|coordinate|prepositional|anaphoric|cataphoric|separable|verb-object|construction)\b|\(bound form\)|\(literary\)|etc\./i;

const CHINESE_LABELS =
  /(数词|量词|名词|动词|形容词|副词|代词|短语|主语|宾语|谓语|状语|定语|补语|助词|连词|介词|分句|复句|疑问句|否定句|祈使句|感叹句|把字句|被字句|离合词|动宾式|动补式|重叠|词缀|前缀|后缀|方位|处所|存现句|兼语句|连动句|双宾句|概数|儿化|轻声|变调|句类|偏正|主谓|兼语|施事)/;

const FIELDS = ["titleEnglish", "pattern", "explanation", "categoryEnglish", "trap"] as const;

describe("grammar cards are written in plain English", () => {
  it("never names a linguistic category the learner has not met", () => {
    const offenders: string[] = [];
    for (const point of getGrammarPoints()) {
      for (const field of FIELDS) {
        const value = point[field];
        if (typeof value !== "string") continue;
        const match = value.match(JARGON);
        if (match) offenders.push(`${point.id} ${field}: "${match[0]}" in ${value}`);
        if (field === "titleEnglish" || field === "pattern") {
          const label = value.match(CHINESE_LABELS);
          if (label) offenders.push(`${point.id} ${field}: "${label[0]}" in ${value}`);
        }
      }
    }
    assert.deepEqual(offenders.slice(0, 20), [], `${offenders.length} grammar card(s) still use jargon`);
  });

  it("scans a surface worth scanning", () => {
    const points = getGrammarPoints();
    assert.ok(points.length >= 500, `only scanned ${points.length} grammar points`);
    assert.ok(points.every((point) => typeof point.explanation === "string"));
  });
});
