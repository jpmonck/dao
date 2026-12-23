import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getWords } from "./load";

/**
 * The vocabulary card is often the first explanation a learner gets.
 *
 * The source dictionaries are written for people who already know grammar:
 * "classifier for certain animals", "(coll.)", "(fig.)", "modal particle".
 * None of that tells a beginner what the word does. Curated overrides and the
 * gloss sanitiser turn those into plain descriptions, and this test keeps the
 * tags from creeping back through a refresh of the dictionary data.
 */

const VOCAB_JARGON =
  /\b(classifier|classifiers|particle|particles|adverb|adverbs|prefix|prefixes|suffix|suffixes|ordinal|ordinals|predicate|adverbial|adverbials|modifier|modifiers|colloquial|interjection|interjections|possessive|structural|modal|modals|nominalising|nominalizing|bound form|measure word|measure words|transitive|intransitive|conjunction|conjunctions|preposition|prepositions|numeral|numerals|clause|clauses|sb|sth)\b|\(e\.g\.|\(i\.e\.|\(fig\.\)|\(coll\.\)|\(old\)|\(math\.\)|\(dialect\)|\(idiom\)|\(TCM\)|\(interj\.\)|\betc\./i;

describe("vocabulary cards are written in plain English", () => {
  it("does not use dictionary grammar labels or abbreviations", () => {
    const offenders: string[] = [];
    for (const word of getWords()) {
      for (const meaning of word.meanings) {
        const match = meaning.match(VOCAB_JARGON);
        if (match) offenders.push(`${word.id} ${word.hanzi}: "${match[0]}" in ${meaning}`);
      }
    }
    assert.deepEqual(offenders.slice(0, 20), [], `${offenders.length} vocabulary gloss(es) still use jargon`);
  });

  it("scans a surface worth scanning", () => {
    const words = getWords();
    assert.ok(words.length > 10000, `only scanned ${words.length} words`);
    assert.ok(words.every((word) => word.meanings.length > 0));
  });
});
