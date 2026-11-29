import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PracticeAttempt } from "@/lib/drills/local-log";
import { SPEAKING_CONVERSATION_POINT } from "./constants";
import { speakingProgress } from "./progress";

function conversationLog(total: number, right: number): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "speaking" as const,
    band: 1,
    correct: index < right,
    point: SPEAKING_CONVERSATION_POINT,
    exerciseId: `hsk1-u00${index + 1}#0`,
  }));
}

describe("conversation progress", () => {
  it("does not judge an empty log", () => {
    const progress = speakingProgress([]);
    assert.equal(progress.items, 0);
    assert.equal(progress.missing, 12);
    assert.equal(progress.passed, false);
  });

  it("passes at eleven of twelve distinct prompts", () => {
    const progress = speakingProgress(conversationLog(12, 11));
    assert.equal(progress.items, 12);
    assert.equal(progress.understood, 11);
    assert.equal(progress.rate, 11 / 12);
    assert.equal(progress.passed, true);
  });

  it("does not pass at ten of twelve", () => {
    const progress = speakingProgress(conversationLog(12, 10));
    assert.equal(progress.passed, false);
    assert.equal(progress.missing, 0);
  });

  it("counts one prompt once, however often it is attempted", () => {
    const repeated: PracticeAttempt[] = Array.from({ length: 40 }, (_, index) => ({
      at: new Date(Date.UTC(2026, 10, 29, 9, 0, index)).toISOString(),
      kind: "speaking" as const,
      band: 1,
      correct: true,
      point: SPEAKING_CONVERSATION_POINT,
      exerciseId: "same-line#0",
    }));
    const progress = speakingProgress(repeated);
    assert.equal(progress.items, 1);
    assert.equal(progress.passed, false);
  });

  it("lets a later answer regress an earlier pass", () => {
    const log = conversationLog(12, 12);
    log.push({
      at: "2026-11-30T09:00:00.000Z",
      kind: "speaking",
      band: 1,
      correct: false,
      point: SPEAKING_CONVERSATION_POINT,
      exerciseId: log[0]!.exerciseId!,
    });
    log.push({
      at: "2026-11-30T09:00:01.000Z",
      kind: "speaking",
      band: 1,
      correct: false,
      point: SPEAKING_CONVERSATION_POINT,
      exerciseId: log[1]!.exerciseId!,
    });
    const progress = speakingProgress(log);
    assert.equal(progress.understood, 10);
    assert.equal(progress.passed, false, "latest answer per prompt wins");
  });

  it("ignores read-aloud intelligibility attempts", () => {
    const readAloud: PracticeAttempt[] = conversationLog(12, 12).map((attempt) => ({
      ...attempt,
      point: "intelligibility",
    }));
    assert.equal(speakingProgress(readAloud).items, 0);
  });
});
