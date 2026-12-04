import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { getGrammar } from "./load";

/**
 * The authored grammar notes.
 *
 * `content/grammar/notes.json` is the one place a teacher writes about Chinese
 * grammar for this course, and it exists because of a specific failure: the
 * official English glossary files 也 and 还 under one row and explains only 也.
 * The build paired that row with the 还 point, so the page printed a sentence
 * labelled "Official English" that never mentions the word in its own title.
 * Official-looking and about a different word is worse than a draft.
 *
 * Two rules come out of that:
 *
 *   1. An authored explanation must mention a character from its own title,
 *      so the pairing cannot drift again silently.
 *   2. Nothing here is about the app. Every claim is about Chinese, and every
 *      trap points at real hanzi the learner will type.
 *
 * Coverage is a ratchet. It only ever goes up: a point that loses its note is a
 * regression, and a point that gains one raises the floor.
 */

const NOTES_PATH = path.join(process.cwd(), "content", "grammar", "notes.json");

interface Note {
  trap?: string;
  explanation?: string;
}

const notes = JSON.parse(fs.readFileSync(NOTES_PATH, "utf8")) as Record<string, Note>;
const entries = Object.entries(notes);
const CJK = /[\u4e00-\u9fff]/g;

function hanziIn(text: string): Set<string> {
  return new Set(text.match(CJK) ?? []);
}

describe("authored grammar notes", () => {
  it("is keyed by real grammar point ids", () => {
    assert.ok(entries.length >= 40, `only ${entries.length} notes`);
    for (const [id] of entries) {
      assert.match(id, /^g\d{3}$/, `"${id}" is not a grammar point id`);
      assert.ok(getGrammar(id), `note for ${id} but no such point exists`);
    }
  });

  it("has no empty or padded field", () => {
    for (const [id, note] of entries) {
      for (const [field, value] of Object.entries(note)) {
        assert.ok(
          field === "trap" || field === "explanation",
          `${id} has unknown field "${field}"`,
        );
        assert.equal(typeof value, "string", `${id}.${field} is not a string`);
        assert.ok(value!.trim().length > 0, `${id}.${field} is blank`);
        assert.equal(value, value!.trim(), `${id}.${field} has surrounding space`);
      }
      assert.ok(
        note.trap || note.explanation,
        `${id} has a record with neither a trap nor an explanation`,
      );
    }
  });

  it("writes a trap long enough to be a sentence", () => {
    for (const [id, note] of entries) {
      if (!note.trap) continue;
      assert.ok(note.trap.length >= 40, `${id} trap is only ${note.trap.length} characters`);
      assert.ok(note.trap.length <= 300, `${id} trap is ${note.trap.length} characters`);
      assert.notEqual(note.trap, note.explanation, `${id} repeats its explanation as the trap`);
      assert.ok(
        (note.trap.match(CJK) ?? []).length >= 2,
        `${id} trap never shows the hanzi it is warning about`,
      );
    }
  });

  /**
   * The failure that started this file: an explanation of 也 attached to 还.
   */
  it("only explains the word in its own title", () => {
    const offenders: string[] = [];
    for (const [id, note] of entries) {
      if (!note.explanation) continue;
      const point = getGrammar(id);
      assert.ok(point);
      const titleHanzi = hanziIn(point.title);
      if (titleHanzi.size === 0) continue;
      const explained = hanziIn(note.explanation);
      const shared = [...titleHanzi].some((char) => explained.has(char));
      if (!shared) offenders.push(`${id} (${point.title})`);
    }
    assert.deepEqual(offenders, [], "these explanations never mention their own title");
  });

  it("fixes the 还 point that the glossary got wrong", () => {
    const hai = getGrammar("g061");
    assert.ok(hai, "g061 is the 还 point; it must exist");
    assert.equal(hai.explanationSource, "authored", "the 还 explanation must not claim to be official");
    assert.ok(hai.explanation?.includes("还"), "the 还 explanation must be about 还");
    assert.ok(hai.trap?.includes("也"), "the trap is the 也/还 confusion, so it must name 也");
  });

  it("keeps band 1 covered, and never gives ground", () => {
    // Band 1 was finished point by point: every one of its 70 points now carries
    // a trap, because the first band is where a habit is formed wrong once and
    // carried for years. Raise, never lower.
    const withTrap = (band: number) =>
      entries.filter(([id, note]) => note.trap && getGrammar(id)?.band === band).length;
    assert.ok(
      withTrap(1) >= 70,
      `band 1 has traps on ${withTrap(1)} points, was 70; adding a note raises this floor`,
    );
    // Band 2 followed in full once its grammar started being drilled: 78 points,
    // every one of them a mistake a learner at this level actually makes.
    assert.ok(
      withTrap(2) >= 78,
      `band 2 has traps on ${withTrap(2)} points, was 78; adding a note raises this floor`,
    );
    // Band 3 is where the language stops being a set of sentences: 是……的,
    // 把, 被, 只有……才, the complements. All 96 points carry one.
    assert.ok(
      withTrap(3) >= 96,
      `band 3 has traps on ${withTrap(3)} points, was 96; adding a note raises this floor`,
    );
    // Bands 4 and 5 are about register and scope rather than word order: 光 and
    // 仅, 并 before a negative, 果然 against 居然. 95 and 70 points, all covered.
    assert.ok(
      withTrap(4) >= 95,
      `band 4 has traps on ${withTrap(4)} points, was 95; adding a note raises this floor`,
    );
    assert.ok(
      withTrap(5) >= 70,
      `band 5 has traps on ${withTrap(5)} points, was 70; adding a note raises this floor`,
    );
    // Band 6 is idioms and colloquial frames — 好不容易, 未必, 得了, 除非…才 —
    // where a literal reading gives the opposite meaning. All 50 carry one.
    assert.ok(
      withTrap(6) >= 50,
      `band 6 has traps on ${withTrap(6)} points, was 50; adding a note raises this floor`,
    );
    // Band 7 is discourse markers and written frames — 归根到底, 尚且…何况,
    // 动不动就. All 134 carry one, so the ceiling of the ladder is covered too.
    assert.ok(
      withTrap(7) >= 134,
      `band 7 has traps on ${withTrap(7)} points, was 134; adding a note raises this floor`,
    );
  });

  it("reaches the page through the loader, not only through the JSON", () => {
    const ordinal = getGrammar("g068");
    assert.ok(ordinal, "g068 is the 第 point; it must exist");
    assert.ok(ordinal.trap?.startsWith("第"), "the ordinal trap must survive the build");
    assert.ok(ordinal.sources.includes("grammar-notes (authored)"), "the note is not credited");
  });

  it("says nothing about the app in a note about Chinese", () => {
    const appWords = /\b(dashboard|the app|this app|planner|algorithm|score|session|backend)\b/i;
    for (const [id, note] of entries) {
      for (const value of [note.trap, note.explanation]) {
        if (!value) continue;
        assert.doesNotMatch(value, appWords, `${id} talks about the app instead of Chinese`);
      }
    }
  });
});
