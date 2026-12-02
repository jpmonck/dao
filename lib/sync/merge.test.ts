import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { EvidenceRecord } from "@/lib/atlas/evidence";
import type { LocalReviewCard } from "@/lib/review/local";
import { createEmptyCard } from "@/lib/spaced-repetition/fsrs";
import {
  buildSyncPayload,
  cardsToPush,
  evidenceToPull,
  evidenceToPush,
  MAX_CARDS_PER_SYNC,
  MAX_EVIDENCE_PER_SYNC,
  type EvidencePush,
} from "@/lib/sync/merge";
import { parseCardPush, parseEvidencePush } from "@/lib/sync/validate";

/**
 * The merge rules, before anything touches a network.
 *
 * These decide whether a second device keeps a learner's progress, so each test
 * is a way progress has been lost in a real sync:
 *
 *  - last-write-wins rewinding an offline device's newer work;
 *  - a fresh device uploading a blank deck over a full one;
 *  - a payload that grows with the log until the route refuses it;
 *  - the browser and the server disagreeing about what a record is, so one
 *    drops what the other sends.
 */

function evidence(
  milestoneId: string,
  at: string,
  status: EvidenceRecord["status"] = "passed",
): EvidenceRecord {
  return {
    milestoneId,
    status,
    at,
    source: "tone-drill",
    measurement: `${milestoneId} canary`,
  };
}

function pushed(milestoneId: string, measuredAt: string): EvidencePush {
  return {
    milestoneId,
    status: "passed",
    source: "tone-drill",
    measurement: "canary",
    measuredAt,
  };
}

function card(wordId: string, hanzi: string, lastReview: Date | null): LocalReviewCard {
  const empty = createEmptyCard(new Date("2026-11-01T00:00:00Z"));
  return {
    wordId,
    hanzi,
    pinyin: "ni hao",
    gloss: "hello",
    band: 1,
    unitId: "hsk1-u001",
    card: {
      ...empty,
      reps: lastReview ? 3 : 0,
      stability: 4,
      difficulty: 5,
      state: lastReview ? "review" : "new",
      lastReview,
      due: new Date("2026-12-10T00:00:00Z"),
    },
  };
}

describe("evidenceToPush", () => {
  it("sends one record per milestone, the latest", () => {
    const payload = evidenceToPush([
      evidence("sound.tones-isolated", "2026-11-01T00:00:00Z", "failed"),
      evidence("sound.tones-isolated", "2026-11-05T00:00:00Z", "passed"),
    ]);
    assert.equal(payload.length, 1);
    assert.equal(payload[0].status, "passed");
    assert.equal(payload[0].measuredAt, "2026-11-05T00:00:00.000Z");
  });

  it("keeps the learner's clock, not the send time", () => {
    const [only] = evidenceToPush([evidence("grammar.bei", "2026-10-01T12:00:00Z")]);
    // The server merges on when the work happened. Substituting "now" would make
    // every sync look newer than every other device's work.
    assert.equal(only.measuredAt, "2026-10-01T12:00:00.000Z");
  });

  it("is empty for a learner with no evidence, so a first sync sends nothing", () => {
    assert.deepEqual(evidenceToPush([]), []);
  });
});

describe("cardsToPush", () => {
  it("skips cards that have never been reviewed", () => {
    const payload = cardsToPush([
      card("hao", "好", null),
      card("ni-hao", "你好", new Date("2026-11-02T00:00:00Z")),
    ]);
    assert.deepEqual(payload.map((entry) => entry.wordId), ["ni-hao"]);
  });

  it("labels a single Han character as a character card", () => {
    const [only] = cardsToPush([card("hao", "好", new Date("2026-11-02T00:00:00Z"))]);
    assert.equal(only.itemKind, "character");
  });

  it("labels a multi-character word as a word card", () => {
    const [only] = cardsToPush([card("ni-hao", "你好", new Date("2026-11-02T00:00:00Z"))]);
    assert.equal(only.itemKind, "word");
  });
});

describe("evidenceToPull", () => {
  it("adds a milestone the browser has never seen", () => {
    assert.equal(evidenceToPull([], [pushed("sound.tones-isolated", "2026-11-01T00:00:00Z")]).length, 1);
  });

  it("refuses a server record older than the browser's", () => {
    const additions = evidenceToPull(
      [evidence("sound.tones-isolated", "2026-11-05T00:00:00Z")],
      [pushed("sound.tones-isolated", "2026-11-01T00:00:00Z")],
    );
    assert.deepEqual(additions, [], "a stale server copy must not be re-added");
  });

  it("takes a server record that is strictly newer", () => {
    const additions = evidenceToPull(
      [evidence("sound.tones-isolated", "2026-11-01T00:00:00Z")],
      [pushed("sound.tones-isolated", "2026-11-09T00:00:00Z")],
    );
    assert.equal(additions.length, 1);
  });

  it("adds nothing when the two agree", () => {
    assert.deepEqual(
      evidenceToPull(
        [evidence("sound.tones-isolated", "2026-11-01T00:00:00Z")],
        [pushed("sound.tones-isolated", "2026-11-01T00:00:00Z")],
      ),
      [],
    );
  });
});

describe("buildSyncPayload", () => {
  it("stays inside the caps the route enforces", () => {
    const deck = Array.from({ length: MAX_CARDS_PER_SYNC + 50 }, (_, index) =>
      card(`w${index}`, "你好", new Date("2026-11-02T00:00:00Z")),
    );
    const log = Array.from({ length: MAX_EVIDENCE_PER_SYNC + 20 }, (_, index) =>
      evidence(`m${index}`, "2026-11-02T00:00:00Z"),
    );
    const payload = buildSyncPayload(log, deck);
    assert.equal(payload.cards.length, MAX_CARDS_PER_SYNC);
    assert.equal(payload.evidence.length, MAX_EVIDENCE_PER_SYNC);
  });
});

describe("the server accepts what this browser produces", () => {
  it("every pushed evidence record parses back to itself", () => {
    const payload = evidenceToPush([
      evidence("sound.tones-isolated", "2026-11-01T00:00:00Z"),
      evidence("grammar.bei", "2026-11-02T00:00:00Z", "failed"),
    ]);
    assert.ok(payload.length > 0);
    for (const record of payload) assert.deepEqual(parseEvidencePush(record), record);
  });

  it("every pushed card parses back to itself", () => {
    const payload = cardsToPush([
      card("hao", "好", new Date("2026-11-02T00:00:00Z")),
      card("ni-hao", "你好", new Date("2026-11-03T00:00:00Z")),
    ]);
    assert.ok(payload.length > 0);
    for (const entry of payload) assert.deepEqual(parseCardPush(entry), entry);
  });

  it("rejects a milestone the atlas does not define", () => {
    assert.equal(
      parseEvidencePush({
        milestoneId: "made.up",
        status: "passed",
        source: "tone-drill",
        measurement: "x",
        measuredAt: "2026-11-01T00:00:00Z",
      }),
      null,
    );
  });

  it("rejects a negative scheduling value", () => {
    assert.equal(
      parseCardPush({
        wordId: "好",
        itemKind: "character",
        stability: -1,
        difficulty: 5,
        reps: 1,
        lapses: 0,
        lastReview: "2026-11-01T00:00:00Z",
        due: "2026-12-01T00:00:00Z",
        state: "review",
      }),
      null,
    );
  });
});
