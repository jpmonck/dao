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
  mergeCards,
  type CardPull,
  type EvidencePush,
} from "@/lib/sync/merge";
import { parseCardPull, parseCardPush, parseEvidencePush } from "@/lib/sync/validate";
import { cardRowToPull, type CardRow } from "@/lib/sync/merge";
import { getWord } from "@/lib/content/load";
import words from "@/content/generated/words.json";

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

function pulled(
  wordId: string,
  hanzi: string,
  lastReview: string | null,
  due = "2026-12-10T00:00:00.000Z",
): CardPull {
  return {
    wordId,
    itemKind: Array.from(hanzi).length === 1 ? "character" : "word",
    hanzi,
    pinyin: "ni hao",
    gloss: "hello",
    band: 1,
    unitId: "hsk1-u001",
    stability: 4,
    difficulty: 5,
    reps: lastReview ? 3 : 0,
    lapses: 0,
    lastReview,
    due,
    state: lastReview ? "review" : "new",
  };
}

describe("mergeCards", () => {
  it("adds a card this browser has never seen, with its snapshot", () => {
    const merged = mergeCards([], [pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z")]);
    assert.equal(merged.added, 1);
    assert.equal(merged.updated, 0);
    assert.equal(merged.cards.length, 1);
    assert.equal(merged.cards[0].wordId, "ni-hao");
    assert.equal(merged.cards[0].hanzi, "你好");
    assert.equal(merged.cards[0].gloss, "hello");
    assert.equal(merged.cards[0].card.reps, 3);
    assert.equal(merged.cards[0].card.state, "review");
  });

  it("does not duplicate a card the browser already holds", () => {
    const local = [card("ni-hao", "你好", new Date("2026-11-02T00:00:00Z"))];
    const merged = mergeCards(local, [pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z")]);
    assert.equal(merged.cards.length, 1);
    assert.equal(merged.added, 0);
    assert.equal(merged.updated, 0);
  });

  it("refuses a server copy older than the browser's answer", () => {
    const local = [card("ni-hao", "你好", new Date("2026-11-09T00:00:00Z"))];
    const merged = mergeCards(local, [pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z")]);
    assert.equal(merged.updated, 0);
    assert.equal(merged.cards[0].card.lastReview?.toISOString(), "2026-11-09T00:00:00.000Z");
  });

  it("takes a server copy whose work is strictly newer", () => {
    const local = [card("ni-hao", "你好", new Date("2026-11-02T00:00:00Z"))];
    const merged = mergeCards(local, [pulled("ni-hao", "你好", "2026-11-09T00:00:00.000Z")]);
    assert.equal(merged.updated, 1);
    assert.equal(merged.cards[0].card.lastReview?.toISOString(), "2026-11-09T00:00:00.000Z");
  });

  it("keeps the browser's card when neither side has reviewed it", () => {
    const merged = mergeCards([], [pulled("ni-hao", "你好", null)]);
    assert.equal(merged.added, 1, "an unreviewed server card is still worth keeping");
    const held = mergeCards([card("ni-hao", "你好", null)], [pulled("ni-hao", "你好", null)]);
    assert.equal(held.updated, 0);
  });

  it("rebuilds the interval the learner is shown from due and last review", () => {
    const merged = mergeCards(
      [],
      [pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z", "2026-11-12T00:00:00.000Z")],
    );
    assert.equal(merged.cards[0].card.scheduledDays, 10);
    // Never read by the scheduler (it recomputes from `lastReview`), and a guess
    // from two timestamps would be fiction.
    assert.equal(merged.cards[0].card.elapsedDays, 0);
  });
});

describe("the browser accepts what the server returns", () => {
  it("every pulled card parses back to itself", () => {
    const entry = pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z");
    assert.deepEqual(parseCardPull(entry), entry);
  });

  it("rejects a card with no word snapshot", () => {
    const { hanzi: _hanzi, ...withoutText } = pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z");
    assert.equal(parseCardPull(withoutText), null);
  });

  it("rejects a band the syllabus does not have", () => {
    const entry = { ...pulled("ni-hao", "你好", "2026-11-02T00:00:00.000Z"), band: 8 };
    assert.equal(parseCardPull(entry), null);
  });
});

describe("a device switch, end to end", () => {
  /**
   * The full path an answer takes: graded card -> push payload -> database row
   * -> pull shape -> merged into an empty device.
   *
   * Each hop already has its own test; this one exists because the promise is
   * about the whole chain. A learner who reviews for a month, signs in on a new
   * phone, and finds every card due again has lost the month, and every unit
   * test above would still have passed.
   */
  const word = words.find((entry) => entry.meanings.length > 0 && entry.id) as {
    id: string;
    hanzi: string;
    pinyin: string;
    meanings: string[];
    band: number;
  };

  it("carries the scheduling of a reviewed card to a device that has never seen it", () => {
    const reviewed = card(word.id, word.hanzi, new Date("2026-11-20T09:00:00Z"));
    reviewed.card.reps = 7;
    reviewed.card.lapses = 2;
    reviewed.card.stability = 31.5;
    reviewed.card.difficulty = 6.25;
    reviewed.card.due = new Date("2026-12-20T09:00:00Z");

    const [pushedCard] = cardsToPush([reviewed]);
    assert.ok(pushedCard);

    // The server upserts and returns the row; `updated_at` is the server's, not
    // the learner's, and no snapshot is stored on the row.
    const row: CardRow = {
      item_id: pushedCard.wordId,
      item_kind: pushedCard.itemKind,
      stability: pushedCard.stability,
      difficulty: pushedCard.difficulty,
      reps: pushedCard.reps,
      lapses: pushedCard.lapses,
      last_review: pushedCard.lastReview,
      due: pushedCard.due,
      state: pushedCard.state,
    };

    const pulledCard = cardRowToPull(row, getWord(word.id));
    assert.ok(pulledCard);
    assert.equal(parseCardPull(pulledCard)?.wordId, word.id);

    const fresh = mergeCards([], [pulledCard]);
    assert.equal(fresh.added, 1);
    const landed = fresh.cards[0];
    assert.equal(landed.card.reps, 7);
    assert.equal(landed.card.lapses, 2);
    assert.equal(landed.card.stability, 31.5);
    assert.equal(landed.card.difficulty, 6.25);
    assert.equal(landed.card.state, "review");
    assert.equal(landed.card.lastReview?.toISOString(), "2026-11-20T09:00:00.000Z");
    assert.equal(landed.card.due.toISOString(), "2026-12-20T09:00:00.000Z");
    assert.equal(landed.hanzi, word.hanzi);
    assert.equal(landed.gloss, word.meanings[0]);
  });

  it("drops a row whose word has left the syllabus instead of inventing one", () => {
    assert.equal(
      cardRowToPull(
        {
          item_id: "not-a-word",
          item_kind: "word",
          stability: 1,
          difficulty: 5,
          reps: 3,
          lapses: 0,
          last_review: "2026-11-01T00:00:00Z",
          due: "2026-11-20T00:00:00Z",
          state: "review",
        },
        getWord("not-a-word"),
      ),
      null,
    );
  });
});
