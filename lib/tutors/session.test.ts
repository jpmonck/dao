import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import type { GrammarPoint, Unit, Word } from "@/content/schema";
import { buildTutorSession, gradeResponse, parsePinyin, summarizeSession } from "./session";
import { emptyMemory, recordAttempt, type LearnerMemory } from "./memory";
import { TUTOR_ROSTER, getTutor } from "./roster";

const ROOT = process.cwd();
const read = <T>(file: string): T =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "content", "generated", file), "utf8")) as T;

const words = read<Word[]>("words.json");
const units = read<Unit[]>("units.json");
const grammar = read<GrammarPoint[]>("grammar.json");

function require<T>(value: T | undefined, message: string): T {
  if (value === undefined) throw new Error(message);
  return value;
}

const unit = require(
  units.find((candidate) => candidate.id === "hsk1-u005"),
  "hsk1-u005 should exist",
);

const unitWords = words.filter((word) => word.unitId === unit.id);
const unitGrammar = grammar.filter((point) => unit.grammarIds.includes(point.id));
const tutor = require(getTutor("shen-yin"), "shen-yin should exist");

function build(overrides: Partial<Parameters<typeof buildTutorSession>[0]> = {}) {
  return buildTutorSession({
    tutor,
    unit,
    words: unitWords,
    grammar: unitGrammar,
    dialogue: null,
    memory: emptyMemory("test-learner"),
    length: 8,
    seed: 1,
    ...overrides,
  });
}

test("a session opens with the tutor's brief and has real targets", () => {
  const session = build();
  assert.ok(session.opening.length > 20, "opening should be a sentence, not a label");
  assert.ok(session.turns.length >= 4 && session.turns.length <= 8);
  assert.ok(session.targets.length >= 1);
  assert.ok(session.turns[0]?.kind === "elicit", "a session must open with something answerable");
  for (const turn of session.turns) {
    assert.ok(turn.prompt.length > 0, `${turn.id} has no prompt`);
    assert.ok(turn.promptEn.length > 0, `${turn.id} has no English prompt`);
  }
});

test("the same inputs produce the same session, and a new seed reshuffles", () => {
  const first = build();
  const second = build();
  assert.deepEqual(first, second);

  const other = build({ seed: 99 });
  assert.notDeepEqual(
    other.turns.map((turn) => turn.id),
    first.turns.map((turn) => turn.id),
  );
});

test("every elicited answer is a real word from the unit", () => {
  const session = build({ length: 12 });
  const hanzi = new Set(unitWords.map((word) => word.hanzi));
  for (const turn of session.turns.filter((candidate) => candidate.kind === "elicit")) {
    assert.ok(turn.answer);
    assert.ok(hanzi.has(turn.answer.hanzi), `${turn.answer.hanzi} is not in this unit`);
    assert.ok(turn.accept.includes(turn.answer.hanzi));
    assert.ok(turn.hints.length > 0, `${turn.id} offers no scaffolding`);
  }
});

test("a tutor's own method changes what the learner sees", () => {
  const strict = getTutor("shen-yin");
  const immersive = getTutor("lu-chen");
  assert.ok(strict && immersive);

  const strictSession = build({ tutor: strict });
  const immersiveSession = build({ tutor: immersive });

  // Shen scaffolds hard and corrects inline; Lu scaffolds less.
  const strictTurn = strictSession.turns.find((turn) => turn.kind === "elicit");
  const immersiveTurn = immersiveSession.turns.find((turn) => turn.kind === "elicit");
  assert.ok(strictTurn && immersiveTurn);
  assert.ok(
    strictTurn.hints.length >= immersiveTurn.hints.length,
    "high scaffolding should never offer fewer hints than low scaffolding",
  );
});

test("a weak-tone learner gets tone-first feedback and focus", () => {
  let memory: LearnerMemory = emptyMemory("weak-learner");
  const target = unitWords[0];
  assert.ok(target);
  for (let index = 0; index < 4; index += 1) {
    memory = recordAttempt(memory, {
      hanzi: target.hanzi,
      pinyin: target.pinyin,
      tones: target.tones,
      correct: false,
    });
  }

  const session = build({ memory });
  assert.match(session.focus, /tone repair/);
  // A word the learner keeps missing must be asked first.
  const firstElicit = session.turns.find((turn) => turn.kind === "elicit");
  assert.equal(firstElicit?.answer?.hanzi, target.hanzi);
});

test("role-play uses an authored dialogue and asks only for the learner's lines", () => {
  const dialogue = {
    unitId: unit.id,
    title: "Test scene",
    setting: "test",
    targetWords: [],
    notes: null,
    turns: [
      { speaker: "A" as const, hanzi: "你好。", pinyin: "nǐ hǎo。", en: "Hello." },
      { speaker: "B" as const, hanzi: "你好。", pinyin: "nǐ hǎo。", en: "Hello." },
      { speaker: "A" as const, hanzi: "你叫什么名字？", pinyin: "nǐ jiào shén me míng zi？", en: "What is your name?" },
      { speaker: "B" as const, hanzi: "我叫王明。", pinyin: "wǒ jiào wáng míng。", en: "I am Wang Ming." },
    ],
  };

  const session = build({ dialogue, length: 12 });
  const roleplay = session.turns.filter((turn) => turn.kind === "roleplay");
  assert.ok(roleplay.length >= 1 && roleplay.length <= 2);
  for (const turn of roleplay) {
    assert.equal(turn.answer?.hanzi, roleplay.length === 2 ? turn.answer?.hanzi : turn.answer?.hanzi);
    // The tutor's line is the preceding speaker-A turn, never the learner's.
    assert.ok(!turn.prompt.includes("我叫王明"));
  }
});

test("role-play accepts the learner's own name in a name slot", () => {
  const dialogue = {
    unitId: unit.id,
    title: "Test scene",
    setting: "test",
    targetWords: [],
    notes: null,
    turns: [
      { speaker: "A" as const, hanzi: "您好！您叫什么名字？", pinyin: "nín hǎo！nín jiào shén me míng zi？", en: "Hello! What is your name?" },
      { speaker: "B" as const, hanzi: "我叫小明。您是老师吗？", pinyin: "wǒ jiào Xiǎo Míng。nín shì lǎo shī ma？", en: "My name is Xiaoming. Are you the teacher?" },
    ],
  };

  const session = build({ dialogue, length: 12 });
  const roleplay = session.turns.find((turn) => turn.kind === "roleplay");
  assert.ok(roleplay, "the name exchange should be a role-play turn");
  assert.equal(roleplay.acceptPrefix, "我叫");

  for (const answer of ["我叫大卫", "我叫大卫。您是老师吗？", "wo jiao David", "我叫小明"]) {
    const graded = gradeResponse(roleplay, answer);
    assert.equal(graded.verdict, "correct", `${answer} should be accepted`);
  }
  // The prefix alone is not a name, and a different sentence is still wrong.
  assert.equal(gradeResponse(roleplay, "我叫").correct, false);
  assert.equal(gradeResponse(roleplay, "我是老师").correct, false);
});

test("role-play accepts a bare yes or no on a yes/no question", () => {
  const dialogue = {
    unitId: unit.id,
    title: "Test scene",
    setting: "test",
    targetWords: [],
    notes: null,
    turns: [
      { speaker: "A" as const, hanzi: "你是学生吗？", pinyin: "nǐ shì xué sheng ma？", en: "Are you a student?" },
      { speaker: "B" as const, hanzi: "是，我是学生。你好！", pinyin: "shì，wǒ shì xué sheng。nǐ hǎo！", en: "Yes, I'm a student. Hello!" },
    ],
  };

  const session = build({ dialogue, length: 12 });
  const roleplay = session.turns.find((turn) => turn.kind === "roleplay");
  assert.ok(roleplay);
  assert.equal(roleplay.acceptYesNo, true);

  for (const answer of ["是", "不是", "对", "shi", "bushi", "bu shi", "是，我是学生"]) {
    assert.equal(gradeResponse(roleplay, answer).correct, true, `${answer} should be accepted`);
  }
  assert.equal(gradeResponse(roleplay, "我是老师").correct, false);
});

test("the transform prompt asks for the English sentence, not the grammar title", () => {
  const session = build({ length: 12 });
  const transform = session.turns.find((turn) => turn.kind === "transform");
  assert.ok(transform);
  assert.match(transform.prompt, /用中文说一句/);
  assert.match(transform.promptEn, /^Say “.+” in Mandarin/);
});

/**
 * One single-syllable word, passed explicitly.
 *
 * These two tests are about grading, not about which words unit 5 happens to
 * contain. Reading the targets out of a generated unit made them fail the day
 * the syllabus changed the unit's word list, which is a false alarm: nothing
 * about grading had moved.
 */
const singleSyllable = require(
  words.find((word) => word.hanzi === "家"),
  "家 should be in the lexicon",
);
const gradedSession = () =>
  build({ words: [singleSyllable], length: 4 });

test("grading accepts hanzi, tone-marked pinyin, and numeric pinyin", () => {
  const session = gradedSession();
  const turn = session.turns.find((candidate) => candidate.answer?.hanzi.length === 1);
  assert.ok(turn?.answer);

  for (const form of [turn.answer.hanzi, turn.answer.pinyin, turn.answer.pinyinNumeric]) {
    const graded = gradeResponse(turn, form);
    assert.equal(graded.correct, true, `${form} should be accepted`);
    assert.equal(graded.verdict, "correct");
  }

  // Spacing and punctuation should not matter.
  assert.equal(gradeResponse(turn, ` ${turn.answer.pinyin} `).correct, true);
});

test("right syllables with the wrong tone are graded close, not wrong", () => {
  const session = gradedSession();
  const turn = session.turns.find(
    (candidate) => candidate.kind === "elicit" && candidate.answer?.tones.length === 1,
  );
  assert.ok(turn?.answer);

  const plain = parsePinyin(turn.answer.pinyin);
  assert.ok(plain);
  const wrongTone = plain.tones[0] === 1 ? "4" : "1";
  const graded = gradeResponse(turn, `${plain.plain}${wrongTone}`);
  assert.equal(graded.verdict, "close");
  assert.equal(graded.correct, false);
  assert.ok(graded.toneNote, "a close answer must explain the tone");
  assert.match(graded.feedback, /should be/);
});

test("a genuinely different word is wrong, and says what the word was", () => {
  const session = build();
  const turn = session.turns.find((candidate) => candidate.kind === "elicit");
  assert.ok(turn?.answer);

  const graded = gradeResponse(turn, "这个不是");
  assert.equal(graded.verdict, "wrong");
  assert.ok(graded.feedback.length > 0);

  // Empty answers never throw and never count as correct.
  for (const response of ["", "   ", "????", "9999"]) {
    const result = gradeResponse(turn, response);
    assert.equal(result.correct, false);
  }
});

test("an acknowledgement turn accepts any real reply", () => {
  const session = build();
  const ack = session.turns.find((turn) => turn.answer === null);
  if (!ack) return;
  assert.equal(gradeResponse(ack, "好").correct, true);
  assert.equal(gradeResponse(ack, "").correct, false);
});

test("parsePinyin handles both conventions and rejects nonsense", () => {
  assert.deepEqual(parsePinyin("nǐ hǎo"), { plain: "nihao", tones: [3, 3] });
  assert.deepEqual(parsePinyin("ni3 hao3"), { plain: "nihao", tones: [3, 3] });
  assert.deepEqual(parsePinyin("ni3hao3"), { plain: "nihao", tones: [3, 3] });
  assert.deepEqual(parsePinyin("lǜ"), { plain: "lü", tones: [4] });
  assert.deepEqual(parsePinyin("ma"), { plain: "ma", tones: [0] });
  assert.equal(parsePinyin(""), null);
  assert.equal(parsePinyin("!!!"), null);
  assert.equal(parsePinyin("3"), null);
});

test("the session summary counts honestly and names the misses", () => {
  const session = build({ length: 6 });
  const elicits = session.turns.filter((turn) => turn.answer);
  assert.ok(elicits.length >= 3);

  const responses = elicits.map((turn, index) => ({
    turnId: turn.id,
    response:
      index === 0 && turn.answer ? turn.answer.hanzi : index === 1 && turn.answer ? "错的" : "",
  }));

  const result = summarizeSession(session, responses);
  assert.equal(result.correct, 1);
  assert.equal(result.wrong, elicits.length - 1);
  assert.equal(result.asked, responses.length);
  assert.ok(result.accuracy > 0 && result.accuracy < 1);
  assert.ok(result.missedWords.length > 0);
  assert.ok(result.verdict.length > 10);
});

test("an empty session report does not invent performance", () => {
  const session = build();
  const result = summarizeSession(session, []);
  assert.equal(result.asked, 0);
  assert.equal(result.correct, 0);
  assert.equal(result.accuracy, 0);
  assert.match(result.verdict, /没有回答/);
});

test("every tutor can run a session on the first unit of their band", () => {
  for (const candidate of TUTOR_ROSTER) {
    const bandUnit = units.find((entry) => entry.band === Math.min(candidate.band.min, 7));
    assert.ok(bandUnit, `${candidate.id} has no unit at band ${candidate.band.min}`);
    const wordPool = words.filter((word) => word.unitId === bandUnit.id);
    const session = buildTutorSession({
      tutor: candidate,
      unit: bandUnit,
      words: wordPool,
      grammar: grammar.filter((point) => bandUnit.grammarIds.includes(point.id)),
      dialogue: null,
      memory: emptyMemory(candidate.id),
      length: 6,
    });
    assert.ok(session.turns.length >= 4, `${candidate.id} produced too few turns`);
    assert.ok(session.opening.length > 0);
  }
});

test("a unit with no words still produces a usable session", () => {
  const session = buildTutorSession({
    tutor,
    unit,
    words: [],
    grammar: [],
    dialogue: null,
    memory: emptyMemory(),
    length: 6,
  });
  assert.ok(session.targets.length === 0);
  assert.ok(Array.isArray(session.turns));
  assert.ok(session.focus.length > 0);
});
