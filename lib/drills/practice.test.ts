import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getGrammarForUnit, getUnit, getUnits, getWordsForUnit, getWordsTaughtBefore } from "@/lib/content/load";
import type { DialogueInput } from "@/lib/content/dialogues";
import { getDialogue } from "@/lib/content/dialogues";
import {
  buildUnitPractice,
  getUnitPractice,
  isReadableByNow,
} from "@/lib/drills/practice";
import type { Exercise, OrderExercise } from "@/lib/drills/grammar";
import type { Word } from "@/content/schema";

/**
 * Unit practice has one invariant that matters: a learner who has finished
 * unit N can read every Chinese character in every item. The interesting
 * failure is not a crash, it is a sentence that looks fine to an author who
 * already knows 哥哥 and quietly uses it five units early.
 */

const HAN = /[\u3400-\u9fff]/;
const BLANK = "＿＿";

function metFor(unitId: string): { words: Word[]; chars: Set<string> } {
  const unit = getUnit(unitId);
  assert.ok(unit, `${unitId} exists`);
  const words = [...getWordsTaughtBefore(unit), ...getWordsForUnit(unitId)];
  const chars = new Set<string>();
  for (const word of words) {
    for (const char of Array.from(word.hanzi)) {
      if (HAN.test(char)) chars.add(char);
    }
  }
  return { words, chars };
}

function chineseOf(exercise: Exercise): string[] {
  if (exercise.kind === "cloze") {
    return [exercise.text.split(BLANK).join(""), ...exercise.options];
  }
  if (exercise.kind === "order") {
    return [exercise.answer, ...exercise.fragments, ...exercise.solution];
  }
  return [exercise.answer];
}

/** The pack is a checked-in artifact, so this suite reads it as shipped. */
const bandOneAndTwo = getUnits().filter((unit) => unit.band <= 2);

describe("unit practice pack", () => {
  it("covers every Band 1 and Band 2 unit", () => {
    const missing = bandOneAndTwo
      .filter((unit) => {
        const practice = getUnitPractice(unit.id);
        return !practice || practice.exercises.length === 0;
      })
      .map((unit) => unit.id);
    assert.deepEqual(missing, [], "every Band 1-2 unit must offer practice");
  });

  it("practises the unit's own grammar, not only its dialogue", () => {
    // A unit dialogue is long enough to fill every slot, so grammar used to lose
    // the competition outright and appeared in 11 of 175 units. The pattern the
    // lesson just taught is the thing most worth practising, so this measures how
    // many units get at least one grammar item and refuses to fall below it.
    const withGrammar = (units: readonly (typeof bandOneAndTwo)[number][]) =>
      units.filter((unit) => {
        const practice = getUnitPractice(unit.id);
        return practice?.exercises.some((exercise) => exercise.source === "grammar");
      }).length;
    // Measured when the quota landed: 156 of 175 across the whole course.
    const all = getUnits();
    assert.ok(
      withGrammar(all) >= 156,
      `only ${withGrammar(all)} units practise their own grammar; was 156`,
    );
    // And a grammar item must never take more than two of the five slots.
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice);
      const grammarItems = practice.exercises.filter(
        (exercise) => exercise.source === "grammar",
      ).length;
      assert.ok(grammarItems <= 2, `${unit.id} has ${grammarItems} grammar items in one set`);
    }
  });

  it("gives every covered unit at least three items and never more than five", () => {
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice, `${unit.id} has practice`);
      assert.ok(
        practice.exercises.length >= 3,
        `${unit.id} has only ${practice.exercises.length} items`,
      );
      assert.ok(
        practice.exercises.length <= 5,
        `${unit.id} has ${practice.exercises.length} items; a set is capped at five`,
      );
      assert.equal(
        practice.ownItems + practice.reviewItems,
        practice.exercises.length,
        `${unit.id} must account for every item as own or review`,
      );
    }
  });

  it("never uses a character the learner has not met by that unit", () => {
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice);
      const { chars } = metFor(unit.id);
      for (const exercise of practice.exercises) {
        for (const text of chineseOf(exercise)) {
          for (const char of Array.from(text)) {
            if (!HAN.test(char)) continue;
            assert.ok(
              chars.has(char),
              `${unit.id} ${exercise.id} uses ${char} in "${text}" before it is taught`,
            );
          }
        }
      }
    }
  });

  it("labels borrowed lines with the earlier unit they came from", () => {
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice);
      for (const exercise of practice.exercises) {
        assert.ok(exercise.unitId === unit.id, `${exercise.id} belongs to its unit`);
        if (exercise.originUnitId === unit.id) continue;
        const origin = getUnit(exercise.originUnitId ?? "");
        assert.ok(origin, `${exercise.id} names a real origin unit`);
        assert.ok(
          origin.band < unit.band || (origin.band === unit.band && origin.index < unit.index),
          `${exercise.id} borrows from a unit that is not earlier`,
        );
        assert.match(
          exercise.grammarTitle,
          new RegExp(`Review: Unit ${origin.index}`),
          `${exercise.id} must disclose its review origin`,
        );
      }
    }
  });

  it("keeps every dialogue-sourced prompt in step with the authored gloss", () => {
    // The pack is generated, but the dialogue is authored. Rebuilding without
    // regenerating (or regenerating without rebuilding) used to leave a prompt
    // saying "Nice to meet you!" over 你好, so the two files are compared here
    // rather than trusted to move together.
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice);
      for (const exercise of practice.exercises) {
        if (exercise.source !== "dialogue") continue;
        const dialogue = getDialogue(exercise.originUnitId ?? "");
        assert.ok(dialogue, `${exercise.id} names a dialogue that exists`);
        const turn = dialogue.turns[exercise.exampleIndex];
        assert.ok(turn, `${exercise.id} points at a missing dialogue turn`);
        assert.equal(exercise.exampleZh, turn.hanzi, `${exercise.id} changed the sentence`);
        assert.equal(exercise.prompt, turn.en, `${exercise.id} changed the gloss`);
      }
    }
  });

  it("keeps exercise ids unique inside a unit", () => {
    for (const unit of bandOneAndTwo) {
      const practice = getUnitPractice(unit.id);
      assert.ok(practice);
      const ids = practice.exercises.map((exercise) => exercise.id);
      assert.equal(new Set(ids).size, ids.length, `${unit.id} repeats an exercise id`);
    }
  });
});

describe("unit practice exercises", () => {
  const all = bandOneAndTwo.flatMap((unit) => getUnitPractice(unit.id)?.exercises ?? []);

  it("builds a cloze with one blank, four options and the answer among them", () => {
    const clozes = all.filter((exercise) => exercise.kind === "cloze");
    assert.ok(clozes.length > 0, "the pack contains cloze items");
    for (const exercise of clozes) {
      assert.equal(exercise.options.length, 4, `${exercise.id} needs four options`);
      assert.equal(
        new Set(exercise.options).size,
        4,
        `${exercise.id} repeats an option`,
      );
      assert.ok(exercise.options.includes(exercise.answer), `${exercise.id} lost its answer`);
      assert.equal(
        exercise.text.split(BLANK).length - 1,
        1,
        `${exercise.id} must contain exactly one blank`,
      );
      assert.equal(
        exercise.text.split(BLANK).join(exercise.answer),
        exercise.exampleZh,
        `${exercise.id} does not reconstruct its source sentence`,
      );
      // A distractor of a different length gives the answer away on sight.
      for (const option of exercise.options) {
        assert.equal(
          Array.from(option).filter((char) => HAN.test(char)).length,
          Array.from(exercise.answer).filter((char) => HAN.test(char)).length,
          `${exercise.id} offers ${option} against a different-length answer`,
        );
      }
      assert.ok(
        exercise.exampleZh.includes(exercise.answer),
        `${exercise.id} answers with text that is not in the sentence`,
      );
    }
  });

  it("builds an order item whose pieces rearrange into exactly its answer", () => {
    const orders = all.filter((exercise): exercise is OrderExercise => exercise.kind === "order");
    assert.ok(orders.length > 0, "the pack contains ordering items");
    for (const exercise of orders) {
      assert.ok(exercise.fragments.length >= 2, `${exercise.id} has too few pieces`);
      assert.equal(
        [...exercise.fragments].sort().join(""),
        [...exercise.solution].sort().join(""),
        `${exercise.id} shuffles a different multiset than it solves`,
      );
      assert.equal(
        exercise.solution.join(""),
        exercise.answer,
        `${exercise.id} solution does not concatenate to the answer`,
      );
      assert.notDeepEqual(
        exercise.fragments,
        exercise.solution,
        `${exercise.id} hands the answer over already ordered`,
      );
      assert.ok(
        exercise.fragments.every((fragment) => Array.from(fragment).length > 0),
        `${exercise.id} contains an empty piece`,
      );
    }
  });

  it("only ever uses the three exercise kinds the drill can grade", () => {
    for (const exercise of all) {
      assert.ok(
        exercise.kind === "cloze" || exercise.kind === "order" || exercise.kind === "translate",
        `${exercise.id} is an ungradable kind`,
      );
    }
  });
});

describe("unit practice generator", () => {
  function inputFor(unitId: string) {
    const unit = getUnit(unitId);
    assert.ok(unit);
    const units = getUnits();
    const position = units.findIndex((candidate) => candidate.id === unitId);
    const earlier = units.slice(0, position).slice(-12).reverse();
    return {
      unit,
      earlierWords: getWordsTaughtBefore(unit),
      unitWords: getWordsForUnit(unitId),
      grammar: getGrammarForUnit(unitId),
      dialogue: getDialogue(unitId) as DialogueInput | null,
      earlierDialogues: earlier
        .map((candidate) => ({
          unit: candidate,
          dialogue: getDialogue(candidate.id) as DialogueInput | null,
        }))
        .filter((entry): entry is { unit: typeof unit; dialogue: DialogueInput } =>
          Boolean(entry.dialogue),
        ),
    };
  }

  it("is deterministic for the same unit and inputs", () => {
    const first = buildUnitPractice(inputFor("hsk1-u008"));
    const second = buildUnitPractice(inputFor("hsk1-u008"));
    assert.deepEqual(second, first);
  });

  it("produces fewer items rather than a leaky one", () => {
    // The generator's contract: every emitted item passes the met-vocabulary
    // test. A unit whose dialogue is entirely later vocabulary can be short,
    // but it cannot be padded with unreadable sentences.
    const practice = buildUnitPractice(inputFor("hsk1-u003"));
    const { chars } = metFor("hsk1-u003");
    for (const exercise of practice.exercises) {
      for (const text of chineseOf(exercise)) {
        assert.ok(
          isReadableByNow(text, chars),
          `hsk1-u003 emitted an unreadable item: "${text}"`,
        );
      }
    }
  });

  it("can return fewer than three items when nothing readable exists", () => {
    const unit = getUnit("hsk1-u001");
    assert.ok(unit);
    const practice = buildUnitPractice({
      unit,
      earlierWords: [],
      unitWords: [],
      grammar: [],
      dialogue: null,
      earlierDialogues: [],
    });
    assert.equal(practice.exercises.length, 0);
  });
});
