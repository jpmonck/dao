import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  PERSONA_MAX_CHARACTERS,
  PERSONA_REPLAY,
  RUBRIC_IS_STRICTER,
  judgePersonaReply,
} from "./persona";

/**
 * A fixed rubric on a replay script, not a live judge. These cases assert what
 * the loop promises a beginner — Mandarin only, short, readable, in character —
 * and nothing about whether the line is warm or apt, which no static check can
 * decide.
 */
describe("the actor's persona rubric", () => {
  for (const entry of PERSONA_REPLAY) {
    it(entry.name, () => {
      const violations = judgePersonaReply(entry.reply, new Set([...entry.met]));
      assert.deepEqual(
        violations.map((violation) => violation.rule).sort(),
        [...entry.expect].sort(),
        `expected ${JSON.stringify(entry.expect)}, got ${JSON.stringify(violations)}`,
      );
    });
  }

  it("has a case for every rule, so a rule cannot be added without a replay", () => {
    const covered = new Set(PERSONA_REPLAY.flatMap((entry) => entry.expect));
    for (const rule of [
      "empty",
      "english",
      "digits",
      "punctuation",
      "too-long",
      "unmet-vocabulary",
      "breaks-character",
    ] as const) {
      assert.ok(covered.has(rule), `no replay case exercises "${rule}"`);
    }
  });

  it("holds the stricter length even where the transport would allow more", () => {
    assert.equal(RUBRIC_IS_STRICTER, true);
    const line = "你".repeat(PERSONA_MAX_CHARACTERS + 1);
    const violations = judgePersonaReply(line, new Set(["你"]));
    assert.deepEqual(
      violations.map((violation) => violation.rule),
      ["too-long"],
    );
  });

  it("accepts an authored-style line that is already taught", () => {
    assert.deepEqual(judgePersonaReply("是，我是学生。", new Set([...("是我是学生。")])), []);
  });
});
