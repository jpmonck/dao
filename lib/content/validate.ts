import { z } from "zod";

import {
  BAND_UNIT_SIZE,
  CharacterSchema,
  GrammarPointSchema,
  HSK_BANDS,
  SpineManifestSchema,
  TaskSchema,
  TopicSchema,
  UnitSchema,
  WordSchema,
  type CharacterEntry,
  type GrammarPoint,
  type SpineManifest,
  type Task,
  type Topic,
  type Unit,
  type Word,
} from "../../content/schema";
import { splitSyllables, toNumeric } from "./pinyin";
import { BAND1_SYLLABUS } from "./syllabus-band1";
import { BAND2_SYLLABUS } from "./syllabus-band2";
import { BAND3_SYLLABUS } from "./syllabus-band3";
import { BAND4_SYLLABUS } from "./syllabus-band4";
import { BAND5_SYLLABUS } from "./syllabus-band5";
import { BAND6_SYLLABUS } from "./syllabus-band6";

/**
 * Pure validation for the generated HSK spine.
 *
 * `validateSpine` never reads files or throws on bad data: it reports errors
 * and warnings as strings so the CLI and tests can share one implementation.
 */

export interface SpinePacks {
  words: Word[];
  characters: CharacterEntry[];
  grammar: GrammarPoint[];
  tasks: Task[];
  topics: Topic[];
  units: Unit[];
  manifest: SpineManifest;
}

export interface ValidationReport {
  errors: string[];
  warnings: string[];
}

const MAX_SCHEMA_ISSUES = 20;
const MAX_LISTED_IDS = 10;

const WORD_ID = /^w\d{5}$/;
const UNIT_ID = /^hsk[1-7]-u\d{3}$/;
const GRAMMAR_ID = /^g\d{3}$/;
const DIGIT = /\d/;
/** Any pinyin spelling of ü: bare ü or one of the four tone-marked forms. */
const UMLAUT = /[üǖǘǚǜ]/;
const ASCII_V = /v/i;

interface IssueBudget {
  remaining: number;
}

function collectSchemaIssues(
  schema: z.ZodTypeAny,
  data: unknown,
  label: string,
  sink: string[],
  budget: IssueBudget,
): void {
  const result = schema.safeParse(data);
  if (result.success) return;
  for (const issue of result.error.issues) {
    if (budget.remaining <= 0) return;
    budget.remaining -= 1;
    const where = issue.path.length > 0 ? issue.path.join(".") : "(root)";
    sink.push(`schema ${label}: ${where}: ${issue.message}`);
  }
}

function listIds(entries: Array<{ id: string }>): string {
  const ids = entries.slice(0, MAX_LISTED_IDS).map((entry) => entry.id);
  return `${ids.join(", ")}${entries.length > MAX_LISTED_IDS ? ", …" : ""}`;
}

export function validateSpine(packs: SpinePacks): ValidationReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const budget: IssueBudget = { remaining: MAX_SCHEMA_ISSUES };

  // 1. Every pack must parse against its contract.
  collectSchemaIssues(WordSchema.array(), packs.words, "words", errors, budget);
  collectSchemaIssues(CharacterSchema.array(), packs.characters, "characters", errors, budget);
  collectSchemaIssues(GrammarPointSchema.array(), packs.grammar, "grammar", errors, budget);
  collectSchemaIssues(TaskSchema.array(), packs.tasks, "tasks", errors, budget);
  collectSchemaIssues(TopicSchema.array(), packs.topics, "topics", errors, budget);
  collectSchemaIssues(UnitSchema.array(), packs.units, "units", errors, budget);
  collectSchemaIssues(SpineManifestSchema, packs.manifest, "manifest", errors, budget);

  // Be defensive: schema failures can leave a pack in an unexpected shape.
  const words: Word[] = Array.isArray(packs.words) ? packs.words : [];
  const characters: CharacterEntry[] = Array.isArray(packs.characters) ? packs.characters : [];
  const grammar: GrammarPoint[] = Array.isArray(packs.grammar) ? packs.grammar : [];
  const tasks: Task[] = Array.isArray(packs.tasks) ? packs.tasks : [];
  const topics: Topic[] = Array.isArray(packs.topics) ? packs.topics : [];
  const units: Unit[] = Array.isArray(packs.units) ? packs.units : [];

  // 2. Id shape and uniqueness.
  const wordIds = new Set<string>();
  for (const word of words) {
    if (!WORD_ID.test(word.id)) {
      errors.push(`word id "${word.id}" does not match ${WORD_ID}`);
    }
    if (wordIds.has(word.id)) {
      errors.push(`duplicate word id "${word.id}"`);
    }
    wordIds.add(word.id);
  }

  const unitIds = new Set<string>();
  for (const unit of units) {
    if (!UNIT_ID.test(unit.id)) {
      errors.push(`unit id "${unit.id}" does not match ${UNIT_ID}`);
    }
    if (unitIds.has(unit.id)) {
      errors.push(`duplicate unit id "${unit.id}"`);
    }
    unitIds.add(unit.id);
  }

  for (const point of grammar) {
    if (!GRAMMAR_ID.test(point.id)) {
      errors.push(`grammar id "${point.id}" does not match ${GRAMMAR_ID}`);
    }
  }

  // 3. Referential integrity and the word <-> unit bijection.
  const wordById = new Map(words.map((word) => [word.id, word]));
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const grammarById = new Map(grammar.map((point) => [point.id, point]));
  const unitsByWord = new Map<string, string[]>();

  for (const unit of units) {
    const seenInUnit = new Set<string>();
    for (const id of Array.isArray(unit.wordIds) ? unit.wordIds : []) {
      if (!wordById.has(id)) {
        errors.push(`unit "${unit.id}" references missing word "${id}"`);
        continue;
      }
      if (seenInUnit.has(id)) continue;
      seenInUnit.add(id);
      const listings = unitsByWord.get(id) ?? [];
      if (!listings.includes(unit.id)) listings.push(unit.id);
      unitsByWord.set(id, listings);
    }
    for (const id of Array.isArray(unit.grammarIds) ? unit.grammarIds : []) {
      if (!grammarById.has(id)) {
        errors.push(`unit "${unit.id}" references missing grammar "${id}"`);
      }
    }
  }

  for (const word of words) {
    const unit = word.unitId ? unitById.get(word.unitId) : undefined;
    const listings = unitsByWord.get(word.id) ?? [];

    if (!word.unitId) {
      errors.push(`word "${word.id}" has an empty unitId`);
    } else if (!unit) {
      errors.push(`word "${word.id}" references missing unit "${word.unitId}"`);
    }

    if (listings.length > 1) {
      errors.push(
        `word "${word.id}" appears in multiple units: ${listings.map((id) => `"${id}"`).join(", ")}`,
      );
    } else if (listings.length === 0) {
      if (unit) {
        errors.push(`word "${word.id}" is assigned to unit "${word.unitId}" but no unit lists it`);
      }
    } else if (listings[0] !== word.unitId) {
      errors.push(
        `word "${word.id}" has unitId "${word.unitId}" but unit "${listings[0]}" lists it`,
      );
    }
  }

  // 4. Unit indices are contiguous from 1 within each band.
  for (const band of HSK_BANDS) {
    const inBand = units
      .filter((unit) => unit.band === band)
      .slice()
      .sort((a, b) => a.index - b.index);
    inBand.forEach((unit, position) => {
      const expected = position + 1;
      if (!Number.isInteger(unit.index) || unit.index !== expected) {
        errors.push(
          `unit "${unit.id}" has index ${unit.index} in band ${band}; expected ${expected} (indices must be contiguous from 1)`,
        );
      }
    });
  }

  // 5. Pinyin is present and pinyinNumeric is derived from it.
  let pinyinMismatches = 0;
  for (const word of words) {
    const pinyin = typeof word.pinyin === "string" ? word.pinyin.trim() : "";
    if (!pinyin) {
      errors.push(`word "${word.id}" has empty pinyin`);
      continue;
    }
    if (pinyinMismatches < 10) {
      const expected = toNumeric(pinyin);
      if (word.pinyinNumeric !== expected) {
        pinyinMismatches += 1;
        errors.push(
          `word "${word.id}" pinyinNumeric "${word.pinyinNumeric}" does not match toNumeric("${pinyin}") = "${expected}"`,
        );
      }
    }
  }

  // 6. One tone per pinyin syllable.
  for (const word of words) {
    const pinyin = typeof word.pinyin === "string" ? word.pinyin.trim() : "";
    if (!pinyin) continue;
    const syllables = splitSyllables(pinyin).length;
    const tones = Array.isArray(word.tones) ? word.tones.length : 0;
    if (tones !== syllables) {
      errors.push(
        `word "${word.id}" has ${tones} tone(s) but pinyin "${word.pinyin}" has ${syllables} syllable(s)`,
      );
    }
  }

  // 7. Word band is valid and agrees with the unit that owns it.
  for (const word of words) {
    if (!Number.isInteger(word.band) || word.band < 1 || word.band > 7) {
      errors.push(`word "${word.id}" has band ${word.band}; expected 1-7`);
    }
    const unit = unitById.get(word.unitId);
    if (unit && unit.band !== word.band) {
      errors.push(
        `word "${word.id}" has band ${word.band} but its unit "${unit.id}" has band ${unit.band}`,
      );
    }
  }

  // 8. Grammar points need at least one usable example.
  for (const point of grammar) {
    const hasExample =
      Array.isArray(point.examples) &&
      point.examples.some((example) => typeof example?.zh === "string" && example.zh.trim() !== "");
    if (!hasExample) {
      errors.push(`grammar "${point.id}" has no example with a non-empty zh`);
    }
  }

  // 9. A digit in the display form means a sense suffix leaked through.
  for (const word of words) {
    if (typeof word.hanzi === "string" && DIGIT.test(word.hanzi)) {
      errors.push(`word "${word.id}" hanzi "${word.hanzi}" contains a digit`);
    }
  }

  // 10. Manifest totals match the packs, and byBand sums to those totals.
  const manifest = packs.manifest;
  const actual = {
    words: words.length,
    characters: characters.length,
    grammar: grammar.length,
    tasks: tasks.length,
    topics: topics.length,
    units: units.length,
  };
  const counts = manifest?.counts;
  if (counts && typeof counts === "object") {
    for (const key of ["words", "characters", "grammar", "tasks", "topics", "units"] as const) {
      if (counts[key] !== actual[key]) {
        errors.push(
          `manifest.counts.${key} is ${counts[key]} but there are ${actual[key]} ${key} in the packs`,
        );
      }
    }
    const writing = characters.filter((character) => character.writing).length;
    if (counts.writingCharacters !== writing) {
      errors.push(
        `manifest.counts.writingCharacters is ${counts.writingCharacters} but ${writing} characters have writing = true`,
      );
    }
  }

  const byBand = manifest?.byBand;
  if (byBand && typeof byBand === "object") {
    for (const key of ["words", "characters", "grammar", "units"] as const) {
      const sum = HSK_BANDS.reduce((total, band) => {
        const entry = byBand[String(band)];
        const value = entry ? Number(entry[key]) : 0;
        return total + (Number.isFinite(value) ? value : 0);
      }, 0);
      const total = counts?.[key];
      if (typeof total === "number" && sum !== total) {
        errors.push(
          `manifest.byBand.${key} sums to ${sum} but manifest.counts.${key} is ${total}`,
        );
      }
    }
  }

  // 11. Content-review warnings (counts plus a short id sample).
  const noMeanings = words.filter(
    (word) =>
      !Array.isArray(word.meanings) ||
      word.meanings.every((meaning) => typeof meaning !== "string" || meaning.trim() === ""),
  );
  if (noMeanings.length > 0) {
    warnings.push(
      `${noMeanings.length} word(s) have empty meanings (ids: ${listIds(noMeanings)})`,
    );
  }

  const flagged = words.filter(
    (word) => Array.isArray(word.reviewFlags) && word.reviewFlags.length > 0,
  );
  if (flagged.length > 0) {
    warnings.push(
      `${flagged.length} word(s) are flagged for review (ids: ${listIds(flagged)})`,
    );
  }

  // A gloss that leads with "surname X" means the wrong reading was selected.
  // It is technically true and useless to a learner, so treat it as a defect.
  // 姓氏 ("family name") is a real noun and must not be caught here.
  const surnameLed = words.filter(
    (word) =>
      Array.isArray(word.meanings) &&
      word.meanings.length > 0 &&
      /^surname\s+\S/i.test(String(word.meanings[0] ?? "")),
  );
  if (surnameLed.length > 0) {
    warnings.push(
      `${surnameLed.length} word(s) lead with a surname reading instead of a usable sense (ids: ${listIds(surnameLed)})`,
    );
  }

  // A gloss is the English sense a learner reads on a card. Dictionary
  // reference notation — classifier codes ("CL:张"), bracketed numeric pinyin
  // ("地支[di4 zhi1]"), traditional/simplified pairs ("動車組|动车组"), a
  // cross-reference that points at another headword ("see 仿效"), or a
  // pronunciation note ("Taiwan pr. [...]") — is not a sense, and one of these
  // was the only gloss of 体检. Treat it as a defect rather than card copy.
  const GLOSS_ARTIFACT =
    /\[[a-zü]+[0-9]|[A-Za-z]+\|[\u4e00-\u9fff]|^CL:|^see [\u4e00-\u9fff]|^variant of [\u4e00-\u9fff]|^erhua variant of |\bpr\.\s*\[/i;
  const artifactGlosses = words.filter(
    (word) =>
      Array.isArray(word.meanings) &&
      word.meanings.some(
        (meaning) => typeof meaning === "string" && GLOSS_ARTIFACT.test(meaning.trim()),
      ),
  );
  if (artifactGlosses.length > 0) {
    warnings.push(
      `${artifactGlosses.length} word(s) print dictionary reference notation as a gloss (ids: ${listIds(artifactGlosses)})`,
    );
  }

  // 12. Mixed ü/v spellings are a data inconsistency, not a tone problem.
  const umlautWords = words.filter(
    (word) => typeof word.pinyin === "string" && UMLAUT.test(word.pinyin),
  );
  const vWords = words.filter(
    (word) => typeof word.pinyin === "string" && ASCII_V.test(word.pinyin),
  );
  if (umlautWords.length > 0 && vWords.length > 0) {
    warnings.push(
      `pinyin mixes "ü" (${umlautWords.length} word(s)) and "v" (${vWords.length} word(s)); ids using "v": ${listIds(vWords)}`,
    );
  }
  const mixedWords = words.filter(
    (word) =>
      typeof word.pinyin === "string" &&
      UMLAUT.test(word.pinyin) &&
      ASCII_V.test(word.pinyin),
  );
  if (mixedWords.length > 0) {
    warnings.push(
      `${mixedWords.length} word(s) use both "ü" and "v" in one pinyin (ids: ${listIds(mixedWords)})`,
    );
  }

  // 13. Units hold the number of words their band expects.
  //
  // Bands 1-6 have authored unit sizes, not a chunker's: a scene can need
  // eight words and the next one twelve. The check that matters there is that
  // the generated unit still matches the syllabus, which is what a drift
  // between the two would look like. Band 7 still chunks evenly.
  const authoredSizes = new Map(
    [
      ...BAND1_SYLLABUS,
      ...BAND2_SYLLABUS,
      ...BAND3_SYLLABUS,
      ...BAND4_SYLLABUS,
      ...BAND5_SYLLABUS,
      ...BAND6_SYLLABUS,
    ].map((unit) => [unit.id, unit.words.length]),
  );
  for (const band of HSK_BANDS) {
    const size = BAND_UNIT_SIZE[band];
    const inBand = units.filter((unit) => unit.band === band);
    if (inBand.length === 0) continue;
    const lastIndex = Math.max(...inBand.map((unit) => unit.index));
    for (const unit of inBand) {
      const count = Array.isArray(unit.wordIds) ? unit.wordIds.length : 0;
      if (band <= 6) {
        const expected = authoredSizes.get(unit.id);
        if (expected === undefined) {
          warnings.push(`unit "${unit.id}" is not in the authored band-${band} syllabus`);
        } else if (count !== expected) {
          warnings.push(
            `unit "${unit.id}" has ${count} words; the syllabus gives it ${expected}`,
          );
        }
        continue;
      }
      if (unit.index === lastIndex) {
        if (count > size) {
          warnings.push(
            `unit "${unit.id}" has ${count} words; band ${band} unit size is ${size} and only the final unit may be shorter`,
          );
        }
      } else if (count !== size) {
        warnings.push(
          `unit "${unit.id}" has ${count} words; expected ${size} for band ${band} (only the final unit may be shorter)`,
        );
      }
    }
  }

  // 14. Character metadata gaps (counts only).
  const noStrokes = characters.filter((character) => character.strokes == null).length;
  if (noStrokes > 0) {
    warnings.push(`${noStrokes} character(s) have no strokes value`);
  }
  const noRadical = characters.filter((character) => !character.radical).length;
  if (noRadical > 0) {
    warnings.push(`${noRadical} character(s) have no radical`);
  }

  // 15. Grammar gloss gaps (count only).
  const noExplanation = grammar.filter(
    (point) => !point.explanation || point.explanation.trim() === "",
  ).length;
  if (noExplanation > 0) {
    warnings.push(`${noExplanation} grammar point(s) have no English explanation`);
  }

  return { errors, warnings };
}
