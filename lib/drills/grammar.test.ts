import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import {
  exampleCoverage,
  generateExercises,
  gradeExercise,
  isUsableExample,
  splitFragments,
  type ClozeExercise,
  type Exercise,
  type OrderExercise,
  type TranslateExercise,
} from "./grammar";

interface OfficialPoint {
  id: string;
  band: number;
  examples: Array<{ zh: string; en: string | null }>;
}

const official = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "content", "generated", "grammar.json"), "utf8"),
) as OfficialPoint[];

const pointById = new Map(official.map((point) => [point.id, point]));
const officialSentences = new Set(official.flatMap((point) => point.examples.map((example) => example.zh)));

interface WordEntry {
  hanzi: string;
  band: number;
}

const words = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "content", "generated", "words.json"), "utf8"),
) as WordEntry[];

/** Vocabulary a learner knows by the end of `band`. */
function vocabulary(band: number): Set<string> {
  return new Set(words.filter((word) => word.band <= band).map((word) => word.hanzi));
}

/** Characters the learner has met by the end of `band`. */
function characters(band: number): Set<string> {
  const seen = new Set<string>();
  for (const word of words) {
    if (word.band > band) continue;
    for (const char of word.hanzi) seen.add(char);
  }
  return seen;
}

function stripPunctuation(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]/gu, "");
}

type Band = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const BAND_ONE = generateExercises({ band: 1, count: 20, seed: 7 });
const BAND_FIVE = generateExercises({ band: 5, count: 20, seed: 7 });
const BAND_SEVEN = generateExercises({ band: 7, count: 20, seed: 7 });

function bandCorpus(band: number): string {
  return official
    .filter((point) => point.band === band)
    .flatMap((point) => point.examples.map((example) => example.zh))
    .join("\n");
}

function isCloze(exercise: Exercise): exercise is ClozeExercise {
  return exercise.kind === "cloze";
}

function isOrder(exercise: Exercise): exercise is OrderExercise {
  return exercise.kind === "order";
}

function isTranslate(exercise: Exercise): exercise is TranslateExercise {
  return exercise.kind === "translate";
}

test("the real corpus produces full band 1 and band 5 sets", () => {
  assert.equal(BAND_ONE.length, 20);
  assert.equal(BAND_FIVE.length, 20);

  const kinds = new Set(BAND_ONE.map((exercise) => exercise.kind));
  assert.ok(kinds.has("cloze"));
  assert.ok(kinds.has("translate"));
  // Band 1 examples are short single clauses, so any ordering item must be
  // built from vocabulary tiles rather than pretend to have clauses.
  for (const exercise of BAND_ONE) {
    if (exercise.kind !== "order") continue;
    assert.equal(
      exercise.granularity,
      "word",
      `${exercise.id} claims clause granularity for a single-clause example`,
    );
  }

  // Band 5 examples are long enough to support all three kinds.
  assert.deepEqual(
    new Set(BAND_FIVE.map((exercise) => exercise.kind)),
    new Set(["cloze", "order", "translate"]),
  );
});

test("cloze items have four unique options and exactly one correct answer", () => {
  const clozes = [...BAND_ONE, ...BAND_FIVE].filter(isCloze);
  assert.ok(clozes.length >= 8);

  for (const exercise of clozes) {
    assert.equal(exercise.options.length, 4, exercise.id);
    assert.equal(new Set(exercise.options).size, 4, `${exercise.id} has duplicate options`);
    assert.equal(
      exercise.options.filter((option) => option === exercise.answer).length,
      1,
      `${exercise.id} does not have exactly one correct option`,
    );
    assert.ok(exercise.options.every((option) => option.length > 0));

    assert.equal(exercise.openEnded, false);
    assert.ok(exercise.text.includes("＿＿"), `${exercise.id} has no blank`);
    assert.equal(exercise.text.replace("＿＿", exercise.answer), exercise.exampleZh);
    assert.ok(exercise.exampleZh.includes(exercise.answer));
    assert.ok(exercise.prompt.length > 0);

    const corpus = bandCorpus(exercise.band);
    for (const option of exercise.options) {
      assert.ok(corpus.includes(option), `${exercise.id} option ${option} is not an official span`);
    }
  }
});

test("order fragments are a permutation that reconstructs the official sentence", () => {
  const orders = [...BAND_ONE, ...BAND_FIVE, ...BAND_SEVEN].filter(isOrder);
  assert.ok(orders.length >= 1, "band 7 should support ordering items");

  for (const exercise of orders) {
    assert.equal(exercise.openEnded, false);
    assert.equal(exercise.solution.join(""), exercise.answer);
    assert.equal(exercise.answer, exercise.exampleZh);
    assert.equal(exercise.fragments.length, exercise.solution.length);
    const maxFragments = exercise.granularity === "word" ? 8 : 12;
    assert.ok(exercise.fragments.length >= 3 && exercise.fragments.length <= maxFragments);
    assert.deepEqual([...exercise.fragments].sort(), [...exercise.solution].sort());
    assert.notDeepEqual(exercise.fragments, exercise.solution, "fragments were not shuffled");

    // Removing each displayed fragment from the solution must leave nothing.
    const remaining = [...exercise.solution];
    for (const fragment of exercise.fragments) {
      const at = remaining.indexOf(fragment);
      assert.ok(at >= 0, `${exercise.id} fragment ${fragment} is not in the sentence`);
      remaining.splice(at, 1);
    }
    assert.deepEqual(remaining, []);
  }
});

test("word tiles keep known words whole and never invent vocabulary", () => {
  const orders = [1, 2, 3, 4, 5, 6, 7]
    .flatMap((band) => generateExercises({ band: band as Band, count: 20, seed: 11 }))
    .filter(isOrder)
    .filter((exercise) => exercise.granularity === "word");

  assert.ok(orders.length >= 7, "every band should contribute at least one word-tile item");

  for (const exercise of orders) {
    const known = vocabulary(exercise.band);
    const knownChars = characters(exercise.band);
    const tiles = exercise.solution.map(stripPunctuation).filter((tile) => tile.length > 0);

    for (const tile of tiles) {
      const ok = known.has(tile) || ([...tile].length === 1 && knownChars.has(tile));
      assert.ok(ok, `${exercise.id} tile ${tile} is not taught by HSK ${exercise.band}`);
    }

    // The tiling must not degenerate into a character scramble.
    const multiChar = tiles.filter((tile) => [...tile].length >= 2);
    assert.ok(multiChar.length >= 2, `${exercise.id} tiles are mostly single characters`);
  }
});

test("translate answers are official example sentences verbatim", () => {
  const translations = [...BAND_ONE, ...BAND_FIVE].filter(isTranslate);
  assert.ok(translations.length >= 8);

  for (const exercise of translations) {
    assert.equal(exercise.openEnded, true);
    assert.equal(exercise.answer, exercise.exampleZh);
    assert.ok(officialSentences.has(exercise.answer));
    assert.ok(exercise.prompt.length > 0);

    const point = pointById.get(exercise.grammarId);
    assert.ok(point, `${exercise.id} names an unknown grammar point`);
    assert.equal(point.band, exercise.band);
    assert.ok(point.examples.some((example) => example.zh === exercise.answer));
  }
});

test("no official example is used twice in one set", () => {
  for (const set of [BAND_ONE, BAND_FIVE]) {
    const exampleKeys = set.map((exercise) => `${exercise.grammarId}:${exercise.exampleIndex}`);
    assert.equal(new Set(exampleKeys).size, set.length);
    assert.equal(new Set(set.map((exercise) => exercise.id)).size, set.length);
  }
});

test("a set is spread across the requested grammar points", () => {
  assert.equal(new Set(BAND_ONE.map((exercise) => exercise.grammarId)).size, 20);
  assert.equal(new Set(BAND_FIVE.map((exercise) => exercise.grammarId)).size, 20);
});

test("splitFragments preserves every official character", () => {
  for (const point of official) {
    for (const example of point.examples) {
      if (!example.zh) continue;
      assert.equal(splitFragments(example.zh).join(""), example.zh);
    }
  }
});

test("the same seed produces byte-identical exercises", () => {
  const first = generateExercises({ band: 1, count: 20, seed: 914 });
  const second = generateExercises({ band: 1, count: 20, seed: 914 });
  assert.deepEqual(first, second);
});

test("a different seed changes the order and the selection", () => {
  const first = generateExercises({ band: 1, count: 20, seed: 7 });
  const second = generateExercises({ band: 1, count: 20, seed: 8 });
  assert.notDeepEqual(
    first.map((exercise) => exercise.id),
    second.map((exercise) => exercise.id),
  );
});

test("gradeExercise accepts the official answer and rejects a wrong one", () => {
  const exercise = BAND_ONE[0];
  assert.ok(exercise);

  const correct = gradeExercise(exercise, exercise.answer);
  assert.equal(correct.correct, true);
  assert.equal(correct.expected, exercise.answer);
  assert.ok(correct.feedback.includes(exercise.grammarId));
  assert.ok(correct.feedback.includes(exercise.grammarTitle));
  if (exercise.explanation) assert.ok(correct.feedback.includes(exercise.explanation));

  // Whitespace and punctuation are ignored, characters are not.
  assert.equal(gradeExercise(exercise, `  ${exercise.answer}  `).correct, true);
  assert.equal(gradeExercise(exercise, `${exercise.answer}。`).correct, true);

  const wrong = gradeExercise(exercise, "这不是正确答案");
  assert.equal(wrong.correct, false);
  assert.equal(wrong.expected, exercise.answer);
  assert.ok(wrong.feedback.includes(exercise.grammarId));
  assert.ok(wrong.feedback.includes(exercise.grammarTitle));
  assert.match(wrong.feedback, /Not quite/);
});

test("gradeExercise marks auto-drafted explanations and never throws", () => {
  const all = generateExercises({ band: 1, count: 100, seed: 3 });
  const autoDrafted = all.find((exercise) => exercise.explanationSource === "auto-drafted");
  assert.ok(autoDrafted, "band 1 should contain an auto-drafted point");
  const feedback = gradeExercise(autoDrafted, "bad answer").feedback;
  assert.match(feedback, /auto-drafted/);
  assert.match(feedback, /needs review/);

  const officialEnglish = all.find((exercise) => exercise.explanationSource === "official-en");
  assert.ok(officialEnglish, "band 1 should contain an official explanation");
  assert.doesNotMatch(
    gradeExercise(officialEnglish, "bad answer").feedback,
    /auto-drafted/,
  );

  for (const response of ["", "   ", "999999999", "x".repeat(10_000), null, undefined]) {
    assert.doesNotThrow(() => gradeExercise(autoDrafted, response as string));
    assert.equal(gradeExercise(autoDrafted, response as string).correct, false);
  }
});

test("requesting more than a point supports returns fewer, never padded items", () => {
  // Pick a real point with the fewest usable examples and over-request from it.
  const thin = official
    .map((point) => ({
      point,
      usable: point.examples.filter(isUsableExample).length,
    }))
    .filter((entry) => entry.usable > 0)
    .sort((a, b) => a.usable - b.usable)[0];
  assert.ok(thin, "the corpus should have at least one glossed example");

  const exercises = generateExercises({
    band: thin.point.band as Band,
    count: 20,
    seed: 7,
    grammarIds: [thin.point.id],
  });
  assert.equal(exercises.length, Math.min(thin.usable, 20));
  assert.ok(exercises.length <= 20);
  assert.equal(new Set(exercises.map((exercise) => exercise.id)).size, exercises.length);
  assert.ok(exercises.every((exercise) => exercise.grammarId === thin.point.id));

  // Everything still comes from the official corpus, even in a thin point.
  const corpus = bandCorpus(thin.point.band);
  for (const exercise of exercises) {
    assert.ok(officialSentences.has(exercise.exampleZh));
    if (!isCloze(exercise)) assert.equal(exercise.answer, exercise.exampleZh);
    if (isCloze(exercise)) {
      assert.ok(exercise.exampleZh.includes(exercise.answer));
      assert.equal(exercise.options.length, 4);
      for (const option of exercise.options) assert.ok(corpus.includes(option));
    }
  }

  // An unknown filter is an empty set, not invented content.
  assert.deepEqual(
    generateExercises({ band: 1, count: 10, seed: 1, grammarIds: ["g999"] }),
    [],
  );
  assert.deepEqual(generateExercises({ band: 1, count: 0, seed: 1 }), []);
  assert.deepEqual(generateExercises({ band: 1, count: 10, seed: 1, grammarIds: ["g081"] }), []);
});

test("coverage reports usable examples and per-kind capability honestly", () => {
  for (const band of [1, 2, 3, 4, 5, 6, 7] as Band[]) {
    const coverage = exampleCoverage(band);
    const points = official.filter((point) => point.band === band);

    assert.equal(coverage.band, band);
    assert.equal(coverage.grammarPoints, points.length);
    assert.equal(
      coverage.examples,
      points.reduce((total, point) => total + point.examples.length, 0),
      `band ${band} example count is wrong`,
    );

    // Independently recompute the usable pool: an example is usable when it is
    // at least four characters and has a non-empty English gloss.
    const allExamples = points.flatMap((point) => point.examples);
    const usable = allExamples.filter(isUsableExample).length;
    const usablePoints = points.filter((point) => point.examples.some(isUsableExample)).length;
    assert.equal(coverage.pointsWithUsableExamples, usablePoints, `band ${band} usable points`);
    assert.equal(coverage.usableExamples, usable, `band ${band} usable pool is wrong`);
    assert.equal(coverage.maxExercises, usable);
    assert.equal(coverage.capable.translate, usable);
    assert.ok(coverage.capable.cloze <= usable);
    assert.ok(coverage.capable.order <= usable);
  }

  // Every band can now drill, because every point kept its official glossary
  // sentence. Nothing may report zero coverage.
  for (const band of [1, 2, 3, 4, 5, 6, 7] as Band[]) {
    const coverage = exampleCoverage(band);
    assert.ok(coverage.usableExamples > 0, `band ${band} cannot drill`);
    assert.ok(coverage.capable.cloze > 0, `band ${band} cannot cloak`);
  }

  assert.ok(
    exampleCoverage(1).capable.order > 0,
    "band 1 short sentences should still support word-tile ordering",
  );
  assert.ok(exampleCoverage(4).capable.order > 0, "band 4 has real multi-clause examples");
  assert.ok(exampleCoverage(7).capable.order > 0, "band 7 has real multi-clause examples");
});
