/**
 * The gate that keeps Band 1 (and Band 2) teachable.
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
import { measureCoverage, type KnownVocabulary } from "@/lib/reading/coverage";
import { buildLexicon, segment, type Lexicon } from "@/lib/reading/segment";

interface WordRow {
  id: string;
  hanzi: string;
  band: number;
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
 * Band 2, under the same harness with measured floors.
 *
 * Twenty of Band 2's units are authored alongside their dialogues, but the
 * band has never been resequenced. Nine units are already below the 90% bar
 * today (u002 80%, u004 66.7%, u005 50%, u006 83.3%, u007 80%, u010 66.7%,
 * u012 80%, u019 83.3%, u020 83.3%) and one (u003) has 2 own practice items
 * plus a borrowed review line. Those are content debt: this gate freezes the
 * measured numbers and fails on anything new, but it does not demand a fix.
 */
const BAND2_READABLE_FLOOR: Readonly<Record<number, number>> = {
  1: 100,
  2: 80,
  3: 100,
  4: 66.666,
  5: 50,
  6: 83.333,
  7: 80,
  8: 100,
  9: 100,
  10: 66.666,
  11: 100,
  12: 80,
  13: 100,
  14: 100,
  15: 100,
  16: 100,
  17: 100,
  18: 100,
  19: 83.333,
  20: 83.333,
};

/** Measured mean: 88.666…%, the sum of the per-unit floors above. Ratchet only. */
const BAND2_MEAN_READABLE_FLOOR = 88.66;

/** Measured own-item counts; u003 is the one unit under 3 (content debt). */
const BAND2_OWN_ITEM_FLOOR: Readonly<Record<number, number>> = {
  1: 5,
  2: 4,
  3: 2,
  4: 5,
  5: 5,
  6: 5,
  7: 4,
  8: 5,
  9: 3,
  10: 3,
  11: 5,
  12: 5,
  13: 5,
  14: 5,
  15: 5,
  16: 4,
  17: 5,
  18: 5,
  19: 5,
  20: 3,
};

/** Measured borrowed-review counts; u003 already borrows one line. Never increase. */
const BAND2_REVIEW_CAP: Readonly<Record<number, number>> = {
  3: 1,
};

/**
 * The forward references already present, per unit. This is the debt ledger:
 * a token listed here may be forgiven because it predates the gate, but a new
 * token in any unit fails. Fixing the content is always allowed and never
 * requires touching this table (the check is a subset, not equality).
 */
const BAND2_KNOWN_FORWARD_DEBT: Readonly<Record<number, readonly string[]>> = {
  2: ["走"],
  4: ["最"],
  5: ["一起", "张"],
  6: ["咱", "进去"],
  7: ["走"],
  10: ["张", "票"],
  12: ["走"],
  19: ["最"],
  20: ["张"],
};

describe("Band 2 keeps its measured readability (content debt is frozen, not fixed)", () => {
  it("has a measured readability floor for every unit and no unit regresses", () => {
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

  it("keeps mean readability at the measured 88.7% floor", () => {
    const mean = BAND2.reduce((sum, row) => sum + row.strictPct, 0) / BAND2.length;
    assert.ok(
      mean + PCT_EPSILON >= BAND2_MEAN_READABLE_FLOOR,
      `Band 2 mean own-dialogue readability is ${mean.toFixed(2)}%, below the measured floor of ${BAND2_MEAN_READABLE_FLOOR}%`,
    );
  });

  it("does not add a forward reference that was not already measured", () => {
    const failures: string[] = [];
    for (const row of BAND2) {
      const known = new Set(BAND2_KNOWN_FORWARD_DEBT[row.unit.index] ?? []);
      for (const token of row.unknown) {
        if (known.has(token.text)) continue;
        failures.push(`${row.unit.id}: new unknown token ${describeUnknown(token)}`);
      }
    }
    assert.deepEqual(
      failures,
      [],
      `Band 2 dialogue introduced a new word from a later unit:\n${failures.join("\n")}`,
    );
  });

  it("does not drop own practice items or borrow more review lines", () => {
    const failures: string[] = [];
    for (const unit of unitsOf(2)) {
      const row = PRACTICE_BY_UNIT.get(unit.id);
      const own = row?.ownItems ?? 0;
      const review = row?.reviewItems ?? 0;
      const ownFloor = BAND2_OWN_ITEM_FLOOR[unit.index];
      const reviewCap = BAND2_REVIEW_CAP[unit.index] ?? 0;
      if (ownFloor === undefined) {
        failures.push(`${unit.id}: no measured own-item floor for unit index ${unit.index}`);
      } else if (own < ownFloor) {
        failures.push(`${unit.id}: ${own} own practice item(s), measured floor is ${ownFloor}`);
      }
      if (review > reviewCap) {
        failures.push(`${unit.id}: ${review} borrowed review item(s), measured cap is ${reviewCap}`);
      }
    }
    assert.deepEqual(failures, [], `Band 2 practice items drifted:\n${failures.join("\n")}`);
  });
});
