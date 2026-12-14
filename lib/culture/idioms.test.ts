import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isStorableId } from "@/lib/drills/local-log";

import { idiomBank, idiomQuestions, idiomsMissing } from "./idioms";
import { IDIOM_ITEMS, idiomVerdict } from "./idioms-shared";

describe("the idiom bank", () => {
  it("holds fifty idioms and nothing is dropped for being malformed", () => {
    assert.deepEqual(idiomsMissing(), []);
    assert.equal(idiomBank().length, IDIOM_ITEMS);
    assert.equal(idiomQuestions().length, IDIOM_ITEMS);
  });

  it("tells the story behind every idiom", () => {
    // The milestone is not recognising a gap-fill but knowing where the idiom
    // comes from; an item with no story can only ever teach half of that.
    for (const idiom of idiomBank()) {
      assert.ok(idiom.story.trim().length >= 30, `${idiom.hanzi} has no story to tell`);
      assert.ok(!/TODO|TBD|placeholder/i.test(idiom.story), `${idiom.hanzi} story is a placeholder`);
    }
  });

  it("never repeats an idiom or an id", () => {
    const bank = idiomBank();
    assert.equal(new Set(bank.map((entry) => entry.id)).size, bank.length);
    assert.equal(new Set(bank.map((entry) => entry.hanzi)).size, bank.length);
  });

  it("takes the idiom out of the sentence, and only then", () => {
    for (const question of idiomQuestions()) {
      const { hanzi, sentence } = question.idiom;
      assert.ok(sentence.includes(hanzi), `${hanzi} is not in its own sentence`);
      assert.equal(question.prompt, sentence.replace(hanzi, "＿＿＿＿"));
      assert.ok(!question.prompt.includes(hanzi), `${hanzi} is still visible in the prompt`);
    }
  });

  it("offers four distinct idioms with the answer among them", () => {
    for (const question of idiomQuestions()) {
      assert.equal(question.options.length, 4, `${question.id} has ${question.options.length} options`);
      assert.equal(new Set(question.options).size, 4, `${question.id} repeats an option`);
      assert.equal(question.options[question.answerIndex], question.idiom.hanzi);
    }
  });

  it("draws every distractor from the bank, so no option is a made-up word", () => {
    const known = new Set(idiomBank().map((entry) => entry.hanzi));
    for (const question of idiomQuestions()) {
      for (const option of question.options) {
        assert.ok(known.has(option), `${option} is offered but is not in the bank`);
      }
    }
  });

  it("uses exercise ids the practice log will keep", () => {
    // The log drops an id it cannot store, and a dropped id means the row is
    // invisible to the evidence rule: fifty answers, no measurement, no error.
    for (const question of idiomQuestions()) {
      assert.ok(isStorableId(question.id), `${question.id} would be dropped by the log`);
    }
  });

  it("does not let one option slot carry the answer", () => {
    // Four-way choice: a slot holding the answer half the time would be worth
    // guessing, and the fail floor assumes it is not.
    const counts = [0, 0, 0, 0];
    for (const question of idiomQuestions()) counts[question.answerIndex]! += 1;
    for (const count of counts) {
      assert.ok(count >= 8 && count <= 18, `answer slots: ${counts.join("/")}`);
    }
  });
});

describe("the verdict", () => {
  it("judges nothing below fifty items", () => {
    assert.equal(idiomVerdict(0, 49), "unjudged");
    assert.equal(idiomVerdict(0, 50), "fail");
  });

  it("fails at chance and above it stops judging", () => {
    assert.equal(idiomVerdict(20, 50), "fail");
    assert.equal(idiomVerdict(21, 50), "unjudged");
    // There is no pass: a perfect sitting is still unjudged, because recognising
    // an idiom in a gap is not using it.
    assert.equal(idiomVerdict(50, 50), "unjudged");
  });
});
