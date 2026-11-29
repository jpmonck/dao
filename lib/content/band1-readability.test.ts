/**
 * The gate that keeps Band 1, Band 2, Band 3, Band 4 and Band 7 teachable.
 *
 * `scripts/measure-band1.ts` is the diagnostic: it prints where a dialogue
 * reaches past its unit. This file is the enforcement. It runs under
 * `pnpm test`, which means `pnpm verify:ci`, the pre-push hook and CI all run
 * it — the measurement stops being a script nobody runs.
 *
 * The rule is the app's own met-vocabulary rule, not a new approximation: a
 * turn is readable when `measureCoverage` finds no unknown word or character
 * after `lib/reading/segment.ts` splits it. Each band is segmented with the
 * words of that band and earlier, so an unmet word is one token (手机) rather
 * than two characters (手 + 机) that look like separate gaps.
 *
 * Every number below was measured on the resequenced Band 1 (`fd4c945`) and
 * is a floor, not a goal: like `COVERAGE_FLOOR` in `scripts/verify-dialogues.ts`,
 * it may only go up. A failure here is content drift, and the fix is the
 * dialogue or the spine, not the floor.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import hsk1 from "@/content/dialogues/hsk1.json";
import hsk2 from "@/content/dialogues/hsk2.json";
import unitsJson from "@/content/generated/units.json";
import wordsJson from "@/content/generated/words.json";
import practice from "@/content/practice/units.json";
import { promptGlosses } from "@/lib/audio/build-lesson";
import { measureBandSequencing } from "@/lib/content/band-sequencing";
import { getWordsForUnit } from "@/lib/content/load";
import { measureCoverage, type KnownVocabulary } from "@/lib/reading/coverage";
import { buildLexicon, segment, type Lexicon } from "@/lib/reading/segment";

interface WordRow {
  id: string;
  hanzi: string;
  band: number;
  /** Homograph senses: 花 (to spend) and 花 (flower) are two rows. */
  sense?: number;
  frequency?: number | null;
}

interface UnitRow {
  id: string;
  band: number;
  index: number;
  wordIds: string[];
}

interface DialogueTurn {
  hanzi: string;
}

interface DialogueRow {
  unitId: string;
  turns: DialogueTurn[];
  names?: Array<{ hanzi: string }>;
}

interface DialoguePack {
  band: number;
  dialogues: DialogueRow[];
}

interface PracticeRow {
  unitId: string;
  band: number;
  ownItems: number;
  reviewItems: number;
}

const WORDS = wordsJson as WordRow[];
const UNITS = unitsJson as UnitRow[];
const PRACTICE_BY_UNIT = new Map(
  (practice as { units: PracticeRow[] }).units.map((row) => [row.unitId, row] as const),
);
const WORD_BY_ID = new Map(WORDS.map((word) => [word.id, word] as const));

const DIALOGUE_PACKS: Readonly<Record<number, DialoguePack>> = {
  1: hsk1 as unknown as DialoguePack,
  2: hsk2 as unknown as DialoguePack,
};

/** The bar the resequencing was for: a unit's own dialogue is material it can read. */
const MET_READABLE_BAR = 90;

/** Percentages come from 5–6 turn dialogues, so allow for float representation. */
const PCT_EPSILON = 0.01;

function unitsOf(band: number): UnitRow[] {
  return UNITS.filter((unit) => unit.band === band).sort((a, b) => a.index - b.index);
}

function dialogueOf(band: number, unitId: string): DialogueRow | undefined {
  return DIALOGUE_PACKS[band]?.dialogues.find((dialogue) => dialogue.unitId === unitId);
}

/** Everything taught in this band up to and including `index`, plus earlier bands. */
function metVocabulary(band: number, index: number): KnownVocabulary {
  const words = new Set<string>();
  const characters = new Set<string>();
  for (const unit of UNITS) {
    if (unit.band > band) continue;
    if (unit.band === band && unit.index > index) continue;
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (!word) continue;
      words.add(word.hanzi);
      for (const character of word.hanzi) characters.add(character);
    }
  }
  return { words, characters };
}

interface UnknownToken {
  text: string;
  kind: "word" | "char";
  /** First unit in this band that teaches the token, or null when it never is. */
  taught: { index: number; as: string } | null;
}

function kindOf(token: string, lexicon: Lexicon): "word" | "char" {
  // `segment` labels a token `word` exactly when the lexicon contains it.
  return lexicon.words.has(token) ? "word" : "char";
}

function taughtInBand(band: number, token: string): { index: number; as: string } | null {
  const bandUnits = unitsOf(band);
  for (const unit of bandUnits) {
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (word?.hanzi === token) return { index: unit.index, as: word.hanzi };
    }
  }
  // A character that is not its own word: report the first word containing it.
  for (const unit of bandUnits) {
    for (const wordId of unit.wordIds) {
      const word = WORD_BY_ID.get(wordId);
      if (word?.hanzi.includes(token)) return { index: unit.index, as: word.hanzi };
    }
  }
  return null;
}

/**
 * One measured exception, named so a later reader can check it.
 *
 * Unit 9's line 我住学校外边，每天坐车上班。uses 每, which the vendor HSK 1 list
 * simply does not contain: it is a 507th-ranked character in the frequency
 * table but not one of the 300 Band 1 words, so 每天 cannot tokenise as a known
 * word. That is a character-level gap in the word list, not a sequencing fault,
 * and it is the only unknown token in Band 1 measured at `fd4c945`.
 *
 * Do not fix this by adding 每 (the band is exactly 300 words) and do not fix
 * it by lowering the bar for everyone (that would hide a real regression).
 */
const BAND1_ALLOWLISTED_GAPS: ReadonlyArray<{ unitId: string; token: string; reason: string }> = [
  {
    unitId: "hsk1-u009",
    token: "每",
    reason:
      "每 is absent from the vendor HSK 1 word list, so 每天 is a character gap, not a later-unit word.",
  },
];

/** The strict (nothing forgiven) figure measured for an allowlisted unit. */
const BAND1_STRICT_FLOOR: Readonly<Record<string, number>> = {
  // hsk1-u009: 5 of 6 turns, the other blocked only by 每.
  "hsk1-u009": 83.333,
};

/**
 * Mean own-dialogue readability across Band 1, measured today as 19 units at
 * 100% and unit 9 at 5/6 (83.333…): 99.1666…%, the "99.2%" in the resequencing
 * commit. Ratchet only.
 */
const BAND1_MEAN_READABLE_FLOOR = 99.16;

/**
 * How far ahead of its unit a dialogue may reach for a word. Measured: zero.
 * The whole point of the resequencing was that a unit's own dialogue uses the
 * vocabulary already taught, so any positive distance is the defect class this
 * file exists to catch (a unit 15 word in a unit 3 line, 的 pushed back to 19).
 * A tolerance of even one unit would let exactly that through for the learner
 * who is in that unit now.
 */
const BAND1_FORWARD_REFERENCE_LIMIT = 0;

interface ReadingUnit {
  unit: UnitRow;
  turns: number;
  /** Turns with no unknown token at all. */
  readable: number;
  /** Turns readable after forgiving this unit's allowlisted character gaps. */
  exemptReadable: number;
  strictPct: number;
  exemptPct: number;
  unknown: UnknownToken[];
}

function measureBand(band: number): ReadingUnit[] {
  // Segment with the band's own words (plus earlier bands) so an unmet word is
  // one unknown token instead of a misleading pile of unknown characters.
  const lexicon = buildLexicon(WORDS.filter((word) => word.band <= band));

  return unitsOf(band).map((unit) => {
    const dialogue = dialogueOf(band, unit.id);
    const turns = dialogue?.turns ?? [];
    const names = new Set((dialogue?.names ?? []).map((name) => name.hanzi));
    const known = metVocabulary(band, unit.index);
    const exempt = new Set(
      BAND1_ALLOWLISTED_GAPS.filter((gap) => gap.unitId === unit.id).map((gap) => gap.token),
    );

    const unknown = new Map<string, UnknownToken>();
    let readable = 0;
    let exemptReadable = 0;

    for (const turn of turns) {
      const coverage = measureCoverage(segment(turn.hanzi, lexicon, names), known);
      if (coverage.unknown.length === 0) {
        readable += 1;
        exemptReadable += 1;
        continue;
      }

      const blocked = coverage.unknown.map((token) => ({
        text: token.text,
        kind: kindOf(token.text, lexicon),
        taught: taughtInBand(band, token.text),
      }));
      for (const token of blocked) unknown.set(token.text, token);
      if (blocked.every((token) => exempt.has(token.text))) exemptReadable += 1;
    }

    return {
      unit,
      turns: turns.length,
      readable,
      exemptReadable,
      strictPct: turns.length === 0 ? 0 : (readable / turns.length) * 100,
      exemptPct: turns.length === 0 ? 0 : (exemptReadable / turns.length) * 100,
      unknown: [...unknown.values()],
    };
  });
}

function describeUnknown(token: UnknownToken): string {
  if (!token.taught) return `${token.text} (${token.kind}, never taught in this band)`;
  return `${token.text} (${token.kind}, taught in unit ${token.taught.index} as ${token.taught.as})`;
}

function describeBlockers(row: ReadingUnit): string {
  return row.unknown.length === 0 ? "no unknown tokens" : row.unknown.map(describeUnknown).join("; ");
}

const BAND1 = measureBand(1);
const BAND2 = measureBand(2);

describe("Band 1 dialogue is readable with the vocabulary already taught", () => {
  it("keeps every unit's own dialogue at or above 90% met-vocabulary reading", () => {
    const failures: string[] = [];
    for (const row of BAND1) {
      // Allowlisted gaps are forgiven only here, and only for the exact token;
      // the next test proves nothing else is being forgiven.
      if (row.exemptPct + PCT_EPSILON < MET_READABLE_BAR) {
        failures.push(
          `${row.unit.id}: ${row.exemptReadable}/${row.turns} turns readable (${row.exemptPct.toFixed(
            1,
          )}%, bar ${MET_READABLE_BAR}%) — ${describeBlockers(row)}`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 1 dialogue drops below ${MET_READABLE_BAR}% readable:\n${failures.join("\n")}`,
    );
  });

  it("forgives only the one named character gap, and a unit 9 regression still fails", () => {
    const failures: string[] = [];
    for (const row of BAND1) {
      const gaps = BAND1_ALLOWLISTED_GAPS.filter((gap) => gap.unitId === row.unit.id);
      if (gaps.length === 0) continue;

      const floor = BAND1_STRICT_FLOOR[row.unit.id] ?? MET_READABLE_BAR;
      if (row.strictPct + PCT_EPSILON < floor) {
        failures.push(
          `${row.unit.id}: strict readability ${row.strictPct.toFixed(1)}% fell below its measured ${floor.toFixed(
            1,
          )}% — ${describeBlockers(row)}`,
        );
      }

      const unexpected = row.unknown.filter((token) => !gaps.some((gap) => gap.token === token.text));
      if (unexpected.length > 0) {
        failures.push(
          `${row.unit.id}: unknown token(s) not on the allowlist — ${unexpected
            .map(describeUnknown)
            .join("; ")}`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `The unit 9 exception is no longer just the named character gap:\n${failures.join("\n")}`,
    );
  });

  it("never reaches past its unit for a word (measured forward distance: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND1) {
      const exempt = new Set(
        BAND1_ALLOWLISTED_GAPS.filter((gap) => gap.unitId === row.unit.id).map((gap) => gap.token),
      );
      for (const token of row.unknown) {
        if (exempt.has(token.text)) continue;
        const distance = token.taught ? token.taught.index - row.unit.index : Number.POSITIVE_INFINITY;
        if (distance > BAND1_FORWARD_REFERENCE_LIMIT) {
          failures.push(`${row.unit.id}: ${describeUnknown(token)} — ${distance} unit(s) ahead`);
        }
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 1 dialogue uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
  });

  it("is exactly 300 Band 1 words, and 300 distinct", () => {
    const band1Words = WORDS.filter((word) => word.band === 1);
    const taught = unitsOf(1).flatMap((unit) => unit.wordIds);
    assert.equal(band1Words.length, 300, "the Band 1 word list must stay 300 words");
    assert.equal(
      new Set(band1Words.map((word) => word.hanzi)).size,
      300,
      "the 300 Band 1 words must be 300 distinct hanzi",
    );
    assert.equal(taught.length, 300, "the Band 1 units must place exactly 300 words");
    assert.equal(new Set(taught).size, 300, "no Band 1 word may be placed in two units");
    const wordIds = new Set(band1Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 1 list",
    );
  });

  it("keeps mean readability at the measured 99.2% floor", () => {
    const mean = BAND1.reduce((sum, row) => sum + row.exemptPct, 0) / BAND1.length;
    assert.ok(
      mean + PCT_EPSILON >= BAND1_MEAN_READABLE_FLOOR,
      `mean own-dialogue readability is ${mean.toFixed(2)}%, below the measured floor of ${BAND1_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 3 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const unit of unitsOf(1)) {
      const row = PRACTICE_BY_UNIT.get(unit.id);
      const own = row?.ownItems ?? 0;
      const review = row?.reviewItems ?? 0;
      if (own < 3) failures.push(`${unit.id}: ${own} own practice item(s), need at least 3`);
      if (review > 0) failures.push(`${unit.id}: ${review} borrowed review item(s), expected 0`);
    }
    assert.deepEqual(failures, [], `Band 1 practice items drifted:\n${failures.join("\n")}`);
  });
});

/**
 * Band 2, under the same harness and the same standard as Band 1.
 *
 * Band 2 used to run on this harness as a debt ledger: nine units below the
 * 90% bar and one (u003) with two own practice items plus a borrowed review
 * line, all frozen so nothing could get worse. It is now resequenced on the
 * same principle as Band 1 — a word moves only when an authored dialogue needs
 * it before its teaching point — and the dialogues are rewritten so no line
 * reaches past its unit at all.
 *
 * Measured after the rewrite: every unit 6/6 turns, mean 100%, every unit five
 * own practice items, zero borrowed review lines. These are floors, not goals:
 * like BAND1_MEAN_READABLE_FLOOR they may only go up.
 */
const BAND2_READABLE_FLOOR: Readonly<Record<number, number>> = {
  1: 100,
  2: 100,
  3: 100,
  4: 100,
  5: 100,
  6: 100,
  7: 100,
  8: 100,
  9: 100,
  10: 100,
  11: 100,
  12: 100,
  13: 100,
  14: 100,
  15: 100,
  16: 100,
  17: 100,
  18: 100,
  19: 100,
  20: 100,
};

/** Measured mean: 100.00% — twenty units at six of six turns. Ratchet only. */
const BAND2_MEAN_READABLE_FLOOR = 100;

/** Measured own-item counts: every Band 2 unit has five. Never lower. */
const BAND2_OWN_ITEM_FLOOR: Readonly<Record<number, number>> = {
  1: 5,
  2: 5,
  3: 5,
  4: 5,
  5: 5,
  6: 5,
  7: 5,
  8: 5,
  9: 5,
  10: 5,
  11: 5,
  12: 5,
  13: 5,
  14: 5,
  15: 5,
  16: 5,
  17: 5,
  18: 5,
  19: 5,
  20: 5,
};

describe("Band 2 meets the Band 1 bar: every unit's own dialogue is met vocabulary", () => {
  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND2) {
      const floor = BAND2_READABLE_FLOOR[row.unit.index];
      if (floor === undefined) {
        failures.push(`${row.unit.id}: no measured readability floor for unit index ${row.unit.index}`);
        continue;
      }
      if (row.strictPct + PCT_EPSILON < floor) {
        failures.push(
          `${row.unit.id}: ${row.readable}/${row.turns} turns readable (${row.strictPct.toFixed(
            1,
          )}%), below its measured ${floor.toFixed(1)}% — ${describeBlockers(row)}`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 2 dialogue readability regressed:\n${failures.join("\n")}`,
    );
  });

  it("never reaches past its unit for a word (measured forward distance: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND2) {
      for (const token of row.unknown) {
        const distance = token.taught ? token.taught.index - row.unit.index : Number.POSITIVE_INFINITY;
        if (distance > 0) {
          failures.push(`${row.unit.id}: ${describeUnknown(token)} — ${distance} unit(s) ahead`);
        }
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 2 dialogue uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
  });

  it("keeps mean readability at the measured 100% floor", () => {
    const mean = BAND2.reduce((sum, row) => sum + row.strictPct, 0) / BAND2.length;
    assert.ok(
      mean + PCT_EPSILON >= BAND2_MEAN_READABLE_FLOOR,
      `Band 2 mean own-dialogue readability is ${mean.toFixed(2)}%, below the measured floor of ${BAND2_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("is exactly 199 Band 2 rows, 199 placed and 198 distinct hanzi", () => {
    const band2Words = WORDS.filter((word) => word.band === 2);
    const taught = unitsOf(2).flatMap((unit) => unit.wordIds);
    assert.equal(band2Words.length, 199, "the Band 2 word list must stay 199 rows");
    assert.equal(
      new Set(band2Words.map((word) => word.hanzi)).size,
      198,
      "花 is taught twice (to spend, flower), so the 199 rows are 198 distinct hanzi",
    );
    assert.equal(taught.length, 199, "the Band 2 units must place exactly 199 words");
    assert.equal(new Set(taught).size, 199, "no Band 2 row may be placed in two units");
    const wordIds = new Set(band2Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 2 list",
    );
    // 花's two senses are separate rows and must both be taught.
    const flower = band2Words.filter((word) => word.hanzi === "花").map((word) => word.sense);
    assert.deepEqual([...flower].sort(), [1, 2], "both senses of 花 are part of the band");
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const unit of unitsOf(2)) {
      const row = PRACTICE_BY_UNIT.get(unit.id);
      const own = row?.ownItems ?? 0;
      const review = row?.reviewItems ?? 0;
      const ownFloor = BAND2_OWN_ITEM_FLOOR[unit.index];
      if (ownFloor === undefined) {
        failures.push(`${unit.id}: no measured own-item floor for unit index ${unit.index}`);
      } else if (own < ownFloor) {
        failures.push(`${unit.id}: ${own} own practice item(s), measured floor is ${ownFloor}`);
      }
      if (review > 0) failures.push(`${unit.id}: ${review} borrowed review item(s), expected 0`);
    }
    assert.deepEqual(failures, [], `Band 2 practice items drifted:\n${failures.join("\n")}`);
  });
});

/**
 * Band 3, measured by the reusable harness in `lib/content/band-sequencing.ts`.
 *
 * Before this work Band 3 had no authored syllabus and no gate: ten of its
 * twenty units sat below the 90% bar, the worst (`hsk3-u002`) at 57.1%, and
 * seventeen tokens were used before the band taught them. The resequencing
 * (`syllabus-band3.ts`) moved function words and structural particles into the
 * scenes that need them, and the dialogues were rewritten against that order.
 *
 * Measured after the rewrite, with the same coverage rule as Bands 1 and 2:
 * every unit 100% readable, zero forward references, five own practice items
 * per unit, zero borrowed review lines. These are floors, not goals.
 */
const BAND3 = measureBandSequencing(3);

/** Measured readability per unit index: all twenty at 100%. Ratchet only. */
const BAND3_READABLE_FLOOR: Readonly<Record<number, number>> = {
  1: 100,
  2: 100,
  3: 100,
  4: 100,
  5: 100,
  6: 100,
  7: 100,
  8: 100,
  9: 100,
  10: 100,
  11: 100,
  12: 100,
  13: 100,
  14: 100,
  15: 100,
  16: 100,
  17: 100,
  18: 100,
  19: 100,
  20: 100,
};

/** Measured mean: 100.00% across twenty units. Ratchet only. */
const BAND3_MEAN_READABLE_FLOOR = 100;

/** Measured own-item counts: every Band 3 unit has five. Never lower. */
const BAND3_OWN_ITEM_FLOOR: Readonly<Record<number, number>> = {
  1: 5,
  2: 5,
  3: 5,
  4: 5,
  5: 5,
  6: 5,
  7: 5,
  8: 5,
  9: 5,
  10: 5,
  11: 5,
  12: 5,
  13: 5,
  14: 5,
  15: 5,
  16: 5,
  17: 5,
  18: 5,
  19: 5,
  20: 5,
};

describe("Band 3 meets the same bar as Bands 1 and 2", () => {
  it("is twenty units and 494 words, every word placed exactly once", () => {
    assert.equal(BAND3.units.length, 20, "the Band 3 spine must stay twenty units");
    assert.equal(BAND3.words, 494, "the Band 3 word list must stay 494 rows");

    const band3Words = WORDS.filter((word) => word.band === 3);
    const taught = unitsOf(3).flatMap((unit) => unit.wordIds);
    assert.equal(taught.length, 494, "the Band 3 units must place exactly 494 words");
    assert.equal(new Set(taught).size, 494, "no Band 3 word may be placed in two units");
    const wordIds = new Set(band3Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 3 list",
    );
  });

  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND3.units) {
      const floor = BAND3_READABLE_FLOOR[row.index];
      if (floor === undefined) {
        failures.push(`${row.unitId}: no measured readability floor for unit index ${row.index}`);
        continue;
      }
      if (row.readablePct + PCT_EPSILON < floor) {
        failures.push(
          `${row.unitId}: ${row.readable}/${row.turns} turns readable (${row.readablePct.toFixed(
            1,
          )}%), below its measured ${floor.toFixed(1)}% — ${
            row.neverTaught.length === 0
              ? "no unknown tokens"
              : row.neverTaught.map((token) => `${token.token} (${token.kind})`).join("; ")
          }`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 3 dialogue readability regressed:\n${failures.join("\n")}`,
    );
  });

  it("never reaches past its unit for a word (measured forward references: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND3.units) {
      for (const reference of row.forwardReferences) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is taught in unit ${
            reference.taught?.index ?? "?"
          } as ${reference.taught?.as ?? "?"} — ${reference.distance ?? "?"} unit(s) ahead`,
        );
      }
      for (const reference of row.neverTaught) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is never taught in Band 3`,
        );
      }
    }
    assert.equal(
      BAND3.totalForwardReferences,
      0,
      `Band 3 uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
    assert.equal(BAND3.turnsWithForwardReferences, 0, "no turn may need a later unit's word");
    assert.deepEqual(failures, [], `Band 3 has unknown dialogue tokens:\n${failures.join("\n")}`);
  });

  it("keeps mean readability at the measured 100% floor", () => {
    assert.ok(
      BAND3.meanReadablePct + PCT_EPSILON >= BAND3_MEAN_READABLE_FLOOR,
      `Band 3 mean own-dialogue readability is ${BAND3.meanReadablePct.toFixed(
        2,
      )}%, below the measured floor of ${BAND3_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const row of BAND3.units) {
      const ownFloor = BAND3_OWN_ITEM_FLOOR[row.index];
      if (ownFloor === undefined) {
        failures.push(`${row.unitId}: no measured own-item floor for unit index ${row.index}`);
      } else if (row.ownItems < ownFloor) {
        failures.push(`${row.unitId}: ${row.ownItems} own practice item(s), measured floor is ${ownFloor}`);
      }
      if (row.reviewItems > 0) {
        failures.push(`${row.unitId}: ${row.reviewItems} borrowed review item(s), expected 0`);
      }
    }
    assert.deepEqual(failures, [], `Band 3 practice items drifted:\n${failures.join("\n")}`);
  });

  it("reproduces the measured Band 1 and Band 2 calibration", () => {
    // The harness is only trustworthy if it agrees with the bands it was
    // generalised from: Band 1 measured 99.2% with 97 own items and no forward
    // references, Band 2 measured 100% with 100 own items. If these drift, the
    // Band 3 numbers above are not comparable to the earlier rework.
    const band1 = measureBandSequencing(1);
    const band2 = measureBandSequencing(2);
    assert.ok(
      band1.meanReadablePct + PCT_EPSILON >= 99.16,
      `harness measures Band 1 at ${band1.meanReadablePct.toFixed(2)}%, not the measured 99.16%`,
    );
    assert.equal(band1.totalForwardReferences, 0, "harness disagrees with Band 1 on forward references");
    assert.ok(band1.totalOwnItems >= 97, `harness measures Band 1 at ${band1.totalOwnItems} own items`);
    assert.ok(
      band2.meanReadablePct + PCT_EPSILON >= 100,
      `harness measures Band 2 at ${band2.meanReadablePct.toFixed(2)}%, not the measured 100%`,
    );
    assert.equal(band2.totalForwardReferences, 0, "harness disagrees with Band 2 on forward references");
    assert.ok(band2.totalOwnItems >= 100, `harness measures Band 2 at ${band2.totalOwnItems} own items`);
  });
});

/**
 * Band 4: 994 rows in twenty-five units.
 *
 * Measured before this work (2026-11-30): mean own-dialogue readability 92.7%,
 * ten units below the 90% bar, worst `hsk4-u004` at 71.4%, 13 forward-reference
 * instances across 12 distinct blockers, 125 own practice items. The band had
 * no authored order, so each scene used words the learner would meet ten or
 * twenty units later.
 *
 * Measured after `syllabus-band4.ts` and the dialogue rewrite: all twenty-five
 * units at 100%, zero forward references, five own practice items per unit,
 * zero borrowed review lines, zero recall-prompt collisions. Floors, not goals.
 */
const BAND4 = measureBandSequencing(4);

/** Measured 2026-11-30: every unit fully readable. Ratchet only. */
const BAND4_READABLE_FLOOR: Readonly<Record<number, number>> = {
  1: 100,
  2: 100,
  3: 100,
  4: 100,
  5: 100,
  6: 100,
  7: 100,
  8: 100,
  9: 100,
  10: 100,
  11: 100,
  12: 100,
  13: 100,
  14: 100,
  15: 100,
  16: 100,
  17: 100,
  18: 100,
  19: 100,
  20: 100,
  21: 100,
  22: 100,
  23: 100,
  24: 100,
  25: 100,
};

/** Measured mean: 100.00% across twenty-five units. Ratchet only. */
const BAND4_MEAN_READABLE_FLOOR = 100;

/** Measured own-item counts: every Band 4 unit has five. Never lower. */
const BAND4_OWN_ITEM_FLOOR: Readonly<Record<number, number>> = {
  1: 5,
  2: 5,
  3: 5,
  4: 5,
  5: 5,
  6: 5,
  7: 5,
  8: 5,
  9: 5,
  10: 5,
  11: 5,
  12: 5,
  13: 5,
  14: 5,
  15: 5,
  16: 5,
  17: 5,
  18: 5,
  19: 5,
  20: 5,
  21: 5,
  22: 5,
  23: 5,
  24: 5,
  25: 5,
};

describe("Band 4 meets the same bar as Bands 1, 2 and 3", () => {
  it("is twenty-five units and 994 words, every row placed exactly once", () => {
    assert.equal(BAND4.units.length, 25, "the Band 4 spine must stay twenty-five units");
    assert.equal(BAND4.words, 994, "the Band 4 word list must stay 994 rows");

    const band4Words = WORDS.filter((word) => word.band === 4);
    const taught = unitsOf(4).flatMap((unit) => unit.wordIds);
    assert.equal(taught.length, 994, "the Band 4 units must place exactly 994 rows");
    assert.equal(new Set(taught).size, 994, "no Band 4 row may be placed in two units");
    assert.equal(
      band4Words.length,
      994,
      "the 生#2 homograph keeps two Band 4 rows, so ids and rows both number 994",
    );
    const wordIds = new Set(band4Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 4 list",
    );
  });

  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND4.units) {
      const floor = BAND4_READABLE_FLOOR[row.index];
      if (floor === undefined) {
        failures.push(`${row.unitId}: no measured readability floor for unit index ${row.index}`);
        continue;
      }
      if (row.readablePct + PCT_EPSILON < floor) {
        failures.push(
          `${row.unitId}: ${row.readable}/${row.turns} turns readable (${row.readablePct.toFixed(
            1,
          )}%), below its measured ${floor.toFixed(1)}% — ${
            row.neverTaught.length === 0
              ? "no unknown tokens"
              : row.neverTaught.map((token) => `${token.token} (${token.kind})`).join("; ")
          }`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 4 dialogue readability regressed:\n${failures.join("\n")}`,
    );
  });

  it("never reaches past its unit for a word (measured forward references: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND4.units) {
      for (const reference of row.forwardReferences) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is taught in unit ${
            reference.taught?.index ?? "?"
          } as ${reference.taught?.as ?? "?"} — ${reference.distance ?? "?"} unit(s) ahead`,
        );
      }
      for (const reference of row.neverTaught) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is never taught in Band 4`,
        );
      }
    }
    assert.equal(
      BAND4.totalForwardReferences,
      0,
      `Band 4 uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
    assert.equal(BAND4.turnsWithForwardReferences, 0, "no turn may need a later unit's word");
    assert.deepEqual(failures, [], `Band 4 has unknown dialogue tokens:\n${failures.join("\n")}`);
  });

  it("keeps mean readability at the measured 100% floor", () => {
    assert.ok(
      BAND4.meanReadablePct + PCT_EPSILON >= BAND4_MEAN_READABLE_FLOOR,
      `Band 4 mean own-dialogue readability is ${BAND4.meanReadablePct.toFixed(
        2,
      )}%, below the measured floor of ${BAND4_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const row of BAND4.units) {
      const ownFloor = BAND4_OWN_ITEM_FLOOR[row.index];
      if (ownFloor === undefined) {
        failures.push(`${row.unitId}: no measured own-item floor for unit index ${row.index}`);
      } else if (row.ownItems < ownFloor) {
        failures.push(`${row.unitId}: ${row.ownItems} own practice item(s), measured floor is ${ownFloor}`);
      }
      if (row.reviewItems > 0) {
        failures.push(`${row.unitId}: ${row.reviewItems} borrowed review item(s), expected 0`);
      }
    }
    assert.deepEqual(failures, [], `Band 4 practice items drifted:\n${failures.join("\n")}`);
  });

  it("has no two words in a unit sharing their leading recall prompt", () => {
    // A "Say: clean" prompt with both 打扫 and 干净 in the unit has two right
    // answers and measures nothing. The same collision rule the lesson builder
    // enforces for Bands 1-3 applies here: two curation moves (相互 and 性)
    // were needed to reach zero.
    const failures: string[] = [];
    for (const unit of unitsOf(4)) {
      const words = getWordsForUnit(unit.id);
      const prompts = promptGlosses(words);
      const seen = new Map<string, string>();
      for (const word of words) {
        const prompt = prompts.get(word.id) ?? "";
        const prior = seen.get(prompt.toLowerCase());
        if (prior) {
          failures.push(`${unit.id}: ${prior} and ${word.hanzi} both prompt "${prompt}"`);
        }
        seen.set(prompt.toLowerCase(), word.hanzi);
      }
    }
    assert.deepEqual(failures, [], `Band 4 recall prompts collide:\n${failures.join("\n")}`);
  });
});

/**
 * Band 7, the corpus's largest band: 5,578 rows in forty units.
 *
 * Measured before this work (2026-11-30): mean own-dialogue readability 84.6%,
 * nineteen of forty units below 90%, worst `hsk7-u009` at 33.3%, 31 forward
 * references across 37 turns, 164 own practice items. The alphabetically
 * chunked order meant each scene was written in vocabulary the learner would
 * not meet for another ten or twenty units.
 *
 * Measured after `syllabus-band7.ts` and the dialogue rewrite: all forty units
 * at 100%, zero forward references, 200 own practice items (five per unit),
 * zero borrowed review lines, and zero recall-prompt collisions. These are
 * floors, not goals: like the Band 1-3 floors they may only go up.
 */
const BAND7 = measureBandSequencing(7);

/** Measured 2026-11-30: all forty units at 6/6 turns readable. Ratchet only. */
const BAND7_READABLE_FLOOR = 100;

/** Measured mean: 100.00% across forty units. Ratchet only. */
const BAND7_MEAN_READABLE_FLOOR = 100;

/** Measured 2026-11-30: five own items in every unit. Never lower. */
const BAND7_OWN_ITEM_FLOOR = 5;

/** Measured forward references: zero, the same limit as Bands 1-3. */
const BAND7_FORWARD_REFERENCE_LIMIT = 0;

describe("Band 7 meets the same bar as Bands 1-3", () => {
  it("is forty units and 5,578 rows, every row placed exactly once", () => {
    assert.equal(BAND7.units.length, 40, "the Band 7 spine must stay forty units");
    assert.equal(BAND7.words, 5578, "the Band 7 word list must stay 5,578 rows");

    const band7Words = WORDS.filter((word) => word.band === 7);
    const taught = unitsOf(7).flatMap((unit) => unit.wordIds);
    assert.equal(taught.length, 5578, "the Band 7 units must place exactly 5,578 rows");
    assert.equal(new Set(taught).size, 5578, "no Band 7 row may be placed in two units");
    // Five spellings carry two senses, so the 5,578 rows are 5,573 distinct hanzi.
    assert.equal(new Set(band7Words.map((word) => word.hanzi)).size, 5573);
    const wordIds = new Set(band7Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 7 list",
    );
  });

  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND7.units) {
      if (row.readablePct + PCT_EPSILON < BAND7_READABLE_FLOOR) {
        const blockers = [...row.forwardReferences, ...row.neverTaught]
          .map((token) => `${token.token} (${token.kind})`)
          .join("; ");
        failures.push(
          `${row.unitId}: ${row.readable}/${row.turns} turns readable (${row.readablePct.toFixed(
            1,
          )}%), below its measured ${BAND7_READABLE_FLOOR}% — ${blockers || "no unknown tokens"}`,
        );
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 7 dialogue readability regressed:\n${failures.join("\n")}`,
    );
  });

  it("never reaches past its unit for a word (measured forward references: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND7.units) {
      for (const reference of row.forwardReferences) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is taught in unit ${
            reference.taught?.index ?? "?"
          } as ${reference.taught?.as ?? "?"} — ${reference.distance ?? "?"} unit(s) ahead`,
        );
      }
      for (const reference of row.neverTaught) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is never taught in Band 7`,
        );
      }
    }
    assert.equal(
      BAND7.totalForwardReferences,
      BAND7_FORWARD_REFERENCE_LIMIT,
      `Band 7 uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
    assert.equal(BAND7.turnsWithForwardReferences, 0, "no turn may need a later unit's word");
    assert.deepEqual(failures, [], `Band 7 has unknown dialogue tokens:\n${failures.join("\n")}`);
  });

  it("keeps mean readability at the measured 100% floor", () => {
    assert.equal(BAND7.unitsBelowBar, 0, "no Band 7 unit may sit below the 90% bar");
    assert.ok(
      BAND7.meanReadablePct + PCT_EPSILON >= BAND7_MEAN_READABLE_FLOOR,
      `Band 7 mean own-dialogue readability is ${BAND7.meanReadablePct.toFixed(
        2,
      )}%, below the measured floor of ${BAND7_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const row of BAND7.units) {
      if (row.ownItems < BAND7_OWN_ITEM_FLOOR) {
        failures.push(
          `${row.unitId}: ${row.ownItems} own practice item(s), measured floor is ${BAND7_OWN_ITEM_FLOOR}`,
        );
      }
      if (row.reviewItems > 0) {
        failures.push(`${row.unitId}: ${row.reviewItems} borrowed review item(s), expected 0`);
      }
    }
    assert.deepEqual(failures, [], `Band 7 practice items drifted:\n${failures.join("\n")}`);
  });

  it("gives every word in a unit its own recall prompt", () => {
    // 5,578 rows at 140 per unit collided 156 times in the alphabetical order.
    // The syllabus spreads those glosses across units; the one collision the
    // scenes themselves force (分担 / 份额 in unit 9) is differentiated in
    // content/vendor/word-overrides.json.
    const failures: string[] = [];
    for (const unit of unitsOf(7)) {
      const words = getWordsForUnit(unit.id);
      const prompts = promptGlosses(words);
      const seen = new Map<string, string>();
      for (const word of words) {
        const prompt = prompts.get(word.id) ?? "";
        const prior = seen.get(prompt.toLowerCase());
        if (prior) {
          failures.push(`${unit.id}: ${prior} and ${word.hanzi} both prompt "${prompt}"`);
        }
        seen.set(prompt.toLowerCase(), word.hanzi);
      }
    }
    assert.deepEqual(failures, [], `Band 7 recall prompts are ambiguous:\n${failures.join("\n")}`);
  });
});

/**
 * Band 5: 1,589 rows in twenty-five units.
 *
 * Measured before this work (2026-11-30): mean own-dialogue readability 97.4%,
 * four units below the 90% bar, worst `hsk5-u016` at 75.0%; five forward
 * references across five turns (约定 u4, 架 and 家务 u6, 老板 u10, 替 u16);
 * 32 recall-prompt collisions in sixteen units; 125 own practice items.
 *
 * Measured after `syllabus-band5.ts` and the dialogue pass: all twenty-five
 * units at 100%, zero forward references, five own practice items per unit,
 * zero borrowed review lines, zero recall-prompt collisions. No gloss override
 * was needed — every collision was separated by placement. These are floors,
 * not goals: like the earlier bands' floors they may only go up.
 */
const BAND5 = measureBandSequencing(5);

/** Measured 2026-11-30: all twenty-five units at 7/7 or 8/8 turns. Ratchet only. */
const BAND5_READABLE_FLOOR = 100;

/** Measured mean: 100.00% across twenty-five units. Ratchet only. */
const BAND5_MEAN_READABLE_FLOOR = 100;

/** Measured 2026-11-30: five own items in every unit. Never lower. */
const BAND5_OWN_ITEM_FLOOR = 5;

/** Measured forward references: zero, the same limit as Bands 1-4 and 7. */
const BAND5_FORWARD_REFERENCE_LIMIT = 0;

describe("Band 5 meets the same bar as Bands 1-4", () => {
  it("is twenty-five units and 1,589 rows, every row placed exactly once", () => {
    assert.equal(BAND5.units.length, 25, "the Band 5 spine must stay twenty-five units");
    assert.equal(BAND5.words, 1589, "the Band 5 word list must stay 1,589 rows");

    const band5Words = WORDS.filter((word) => word.band === 5);
    const taught = unitsOf(5).flatMap((unit) => unit.wordIds);
    assert.equal(taught.length, 1589, "the Band 5 units must place exactly 1,589 rows");
    assert.equal(new Set(taught).size, 1589, "no Band 5 row may be placed in two units");
    // 称/称#2 and 批/批#2 are duplicate senses of one spelling, so the rows are
    // 1,586 distinct hanzi but 1,589 distinct ids.
    assert.equal(new Set(band5Words.map((word) => word.hanzi)).size, 1586);
    const wordIds = new Set(band5Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 5 list",
    );
  });

  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND5.units) {
      if (row.readablePct + PCT_EPSILON < BAND5_READABLE_FLOOR) {
        const blockers = [...row.forwardReferences, ...row.neverTaught]
          .map((token) => `${token.token} (${token.kind})`)
          .join("; ");
        failures.push(
          `${row.unitId}: ${row.readable}/${row.turns} turns readable (${row.readablePct.toFixed(
            1,
          )}%), below its measured ${BAND5_READABLE_FLOOR}% — ${blockers || "no unknown tokens"}`,
        );
      }
    }
    assert.deepEqual(failures, [], `Band 5 dialogue readability regressed:\n${failures.join("\n")}`);
  });

  it("never reaches past its unit for a word (measured forward references: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND5.units) {
      for (const reference of row.forwardReferences) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is taught in unit ${
            reference.taught?.index ?? "?"
          } as ${reference.taught?.as ?? "?"} — ${reference.distance ?? "?"} unit(s) ahead`,
        );
      }
      for (const reference of row.neverTaught) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is never taught in Band 5`,
        );
      }
    }
    assert.equal(
      BAND5.totalForwardReferences,
      BAND5_FORWARD_REFERENCE_LIMIT,
      `Band 5 uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
    assert.equal(BAND5.turnsWithForwardReferences, 0, "no turn may need a later unit's word");
    assert.deepEqual(failures, [], `Band 5 has unknown dialogue tokens:\n${failures.join("\n")}`);
  });

  it("keeps mean readability at the measured 100% floor", () => {
    assert.equal(BAND5.unitsBelowBar, 0, "no Band 5 unit may sit below the 90% bar");
    assert.ok(
      BAND5.meanReadablePct + PCT_EPSILON >= BAND5_MEAN_READABLE_FLOOR,
      `Band 5 mean own-dialogue readability is ${BAND5.meanReadablePct.toFixed(
        2,
      )}%, below the measured floor of ${BAND5_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const row of BAND5.units) {
      if (row.ownItems < BAND5_OWN_ITEM_FLOOR) {
        failures.push(
          `${row.unitId}: ${row.ownItems} own practice item(s), measured floor is ${BAND5_OWN_ITEM_FLOOR}`,
        );
      }
      if (row.reviewItems > 0) {
        failures.push(`${row.unitId}: ${row.reviewItems} borrowed review item(s), expected 0`);
      }
    }
    assert.deepEqual(failures, [], `Band 5 practice items drifted:\n${failures.join("\n")}`);
  });

  it("gives every word in a unit its own recall prompt", () => {
    // The raw alphabetical chunks collided 32 times in sixteen units
    // (保持/保留, 预报/预测/预计, and thirty others). The syllabus separates
    // every one by placement; no gloss override was needed.
    const failures: string[] = [];
    for (const unit of unitsOf(5)) {
      const words = getWordsForUnit(unit.id);
      const prompts = promptGlosses(words);
      const seen = new Map<string, string>();
      for (const word of words) {
        const prompt = prompts.get(word.id) ?? "";
        const prior = seen.get(prompt.toLowerCase());
        if (prior) {
          failures.push(`${unit.id}: ${prior} and ${word.hanzi} both prompt "${prompt}"`);
        }
        seen.set(prompt.toLowerCase(), word.hanzi);
      }
    }
    assert.deepEqual(failures, [], `Band 5 recall prompts are ambiguous:\n${failures.join("\n")}`);
  });
});

/**
 * Band 6: 1,786 rows in twenty-five units.
 *
 * Measured before this work (2026-11-30): mean own-dialogue readability 99.0%,
 * two units below the 90% bar, worst `hsk6-u015` at 87.5%; two forward
 * references across two turns (听话 u15, 学会 u16); 26 recall-prompt collisions
 * in sixteen units; 125 own practice items.
 *
 * Measured after `syllabus-band6.ts` and the dialogue pass: all twenty-five
 * units at 100%, zero forward references, five own practice items per unit,
 * zero borrowed review lines, zero recall-prompt collisions. No gloss override
 * was needed. Floors, not goals.
 */
const BAND6 = measureBandSequencing(6);

/** Measured 2026-11-30: all twenty-five units fully readable. Ratchet only. */
const BAND6_READABLE_FLOOR = 100;

/** Measured mean: 100.00% across twenty-five units. Ratchet only. */
const BAND6_MEAN_READABLE_FLOOR = 100;

/** Measured 2026-11-30: five own items in every unit. Never lower. */
const BAND6_OWN_ITEM_FLOOR = 5;

/** Measured forward references: zero, the same limit as Bands 1-5 and 7. */
const BAND6_FORWARD_REFERENCE_LIMIT = 0;

describe("Band 6 meets the same bar as Bands 1-5", () => {
  it("is twenty-five units and 1,786 rows, every row placed exactly once", () => {
    assert.equal(BAND6.units.length, 25, "the Band 6 spine must stay twenty-five units");
    assert.equal(BAND6.words, 1786, "the Band 6 word list must stay 1,786 rows");

    const band6Words = WORDS.filter((word) => word.band === 6);
    const taught = unitsOf(6).flatMap((unit) => unit.wordIds);
    assert.equal(taught.length, 1786, "the Band 6 units must place exactly 1,786 rows");
    assert.equal(new Set(taught).size, 1786, "no Band 6 row may be placed in two units");
    // Three spellings carry two senses, so the rows are 1,783 distinct hanzi.
    assert.equal(new Set(band6Words.map((word) => word.hanzi)).size, 1783);
    const wordIds = new Set(band6Words.map((word) => word.id));
    assert.deepEqual(
      taught.filter((id) => !wordIds.has(id)),
      [],
      "a unit teaches a word that is not in the Band 6 list",
    );
  });

  it("keeps every unit's own dialogue fully readable", () => {
    const failures: string[] = [];
    for (const row of BAND6.units) {
      if (row.readablePct + PCT_EPSILON < BAND6_READABLE_FLOOR) {
        const blockers = [...row.forwardReferences, ...row.neverTaught]
          .map((token) => `${token.token} (${token.kind})`)
          .join("; ");
        failures.push(
          `${row.unitId}: ${row.readable}/${row.turns} turns readable (${row.readablePct.toFixed(
            1,
          )}%), below its measured ${BAND6_READABLE_FLOOR}% — ${blockers || "no unknown tokens"}`,
        );
      }
    }
    assert.deepEqual(failures, [], `Band 6 dialogue readability regressed:\n${failures.join("\n")}`);
  });

  it("never reaches past its unit for a word (measured forward references: 0)", () => {
    const failures: string[] = [];
    for (const row of BAND6.units) {
      for (const reference of row.forwardReferences) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is taught in unit ${
            reference.taught?.index ?? "?"
          } as ${reference.taught?.as ?? "?"} — ${reference.distance ?? "?"} unit(s) ahead`,
        );
      }
      for (const reference of row.neverTaught) {
        failures.push(
          `${row.unitId}: ${reference.token} (${reference.kind}) is never taught in Band 6`,
        );
      }
    }
    assert.equal(
      BAND6.totalForwardReferences,
      BAND6_FORWARD_REFERENCE_LIMIT,
      `Band 6 uses vocabulary before its unit teaches it:\n${failures.join("\n")}`,
    );
    assert.equal(BAND6.turnsWithForwardReferences, 0, "no turn may need a later unit's word");
    assert.deepEqual(failures, [], `Band 6 has unknown dialogue tokens:\n${failures.join("\n")}`);
  });

  it("keeps mean readability at the measured 100% floor", () => {
    assert.equal(BAND6.unitsBelowBar, 0, "no Band 6 unit may sit below the 90% bar");
    assert.ok(
      BAND6.meanReadablePct + PCT_EPSILON >= BAND6_MEAN_READABLE_FLOOR,
      `Band 6 mean own-dialogue readability is ${BAND6.meanReadablePct.toFixed(
        2,
      )}%, below the measured floor of ${BAND6_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("gives every unit at least 5 own practice items and borrows none", () => {
    const failures: string[] = [];
    for (const row of BAND6.units) {
      if (row.ownItems < BAND6_OWN_ITEM_FLOOR) {
        failures.push(
          `${row.unitId}: ${row.ownItems} own practice item(s), measured floor is ${BAND6_OWN_ITEM_FLOOR}`,
        );
      }
      if (row.reviewItems > 0) {
        failures.push(`${row.unitId}: ${row.reviewItems} borrowed review item(s), expected 0`);
      }
    }
    assert.deepEqual(failures, [], `Band 6 practice items drifted:\n${failures.join("\n")}`);
  });

  it("gives every word in a unit its own recall prompt", () => {
    // The raw chunks collided 26 times in sixteen units (才华/才能,
    // 能量/能源/频道, and twenty-three others). Placement separates every one.
    const failures: string[] = [];
    for (const unit of unitsOf(6)) {
      const words = getWordsForUnit(unit.id);
      const prompts = promptGlosses(words);
      const seen = new Map<string, string>();
      for (const word of words) {
        const prompt = prompts.get(word.id) ?? "";
        const prior = seen.get(prompt.toLowerCase());
        if (prior) {
          failures.push(`${unit.id}: ${prior} and ${word.hanzi} both prompt "${prompt}"`);
        }
        seen.set(prompt.toLowerCase(), word.hanzi);
      }
    }
    assert.deepEqual(failures, [], `Band 6 recall prompts are ambiguous:\n${failures.join("\n")}`);
  });
});
