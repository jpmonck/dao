import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PracticeAttempt } from "@/lib/drills/local-log";
import { createEmptyCard } from "@/lib/spaced-repetition/fsrs";
import type { LocalReviewCard } from "@/lib/review/local";
import { weakTones } from "@/lib/drills/local-log";
import {
  attemptFingerprint,
  attemptFromRow,
  attemptToPush,
  attemptsToPush,
  buildSyncPayload,
  MAX_ATTEMPTS_PER_PUSH,
  buildFlushPayload,
  mergeAttempts,
  syncSignature,
} from "@/lib/sync/merge";
import { parseAttemptPush } from "@/lib/sync/validate";
import { classifyWriteError } from "@/lib/sync/write-outcome";

/**
 * The practice log is the record of what a learner has actually done, and it is
 * what most milestones read. Syncing it is a set union, and these tests are the
 * ways a union goes wrong:
 *
 *  - a fingerprint that is not stable across a round trip, so every push
 *    duplicates the whole log;
 *  - a fingerprint that is too coarse, so two different answers collapse and a
 *    learner's drill count quietly falls;
 *  - a merge that replaces instead of unions, so a device that has been offline
 *    loses the week the other one did;
 *  - a row the browser would drop on read being accepted on write, so the log
 *    looks synced until the page reloads.
 */

/** A reviewed card, the way a real deck holds one. */
function reviewCard(lastReview: Date): LocalReviewCard {
  return {
    wordId: "hao",
    hanzi: "好",
    pinyin: "hǎo",
    gloss: "good",
    band: 1,
    unitId: "hsk1-u007",
    card: {
      ...createEmptyCard(new Date("2026-11-01T00:00:00Z")),
      reps: 3,
      stability: 4,
      difficulty: 5,
      state: "review",
      lastReview,
      due: new Date("2026-12-10T00:00:00Z"),
    },
  };
}

function attempt(overrides: Partial<PracticeAttempt> = {}): PracticeAttempt {
  return {
    at: "2026-11-02T09:00:00.000Z",
    kind: "tone",
    band: 1,
    correct: true,
    ...overrides,
  };
}

describe("attemptFingerprint", () => {
  it("is stable across a JSON round trip, which is what a push is", () => {
    const original = attempt({ kind: "grammar", point: "g035", exerciseId: "g035-2" });
    const through = attemptToPush(original);
    const back = attemptFromRow(through);
    assert.equal(attemptFingerprint(back), attemptFingerprint(original));
  });

  it("separates two answers to different items in the same millisecond", () => {
    const first = attempt({ kind: "grammar", point: "g035", exerciseId: "a" });
    const second = attempt({ kind: "grammar", point: "g047", exerciseId: "b" });
    // A grammar drill answers several points in a burst. Collapsing them would
    // look like a learner who answered half as much as they did.
    assert.notEqual(attemptFingerprint(first), attemptFingerprint(second));
  });

  it("separates the same item answered with and without a tone pattern", () => {
    assert.notEqual(
      attemptFingerprint(attempt({ tones: [3] })),
      attemptFingerprint(attempt({ tones: [4] })),
    );
  });

  it("collapses a genuine duplicate, so a retry cannot inflate a count", () => {
    assert.equal(attemptFingerprint(attempt()), attemptFingerprint(attempt()));
  });

  it("uses canonical time, so two spellings of one instant agree", () => {
    const utc = attempt({ at: "2026-11-02T09:00:00.000Z" });
    const offset = attempt({ at: "2026-11-02T20:00:00.000+11:00" });
    assert.equal(attemptFingerprint(utc), attemptFingerprint(offset));
  });
});

describe("attemptsToPush", () => {
  it("sends newest first, so a capped push keeps the rows the app can still read", () => {
    const log = [
      attempt({ at: "2026-11-01T00:00:00.000Z" }),
      attempt({ at: "2026-11-02T00:00:00.000Z" }),
      attempt({ at: "2026-11-03T00:00:00.000Z" }),
    ];
    const rows = attemptsToPush(log);
    assert.deepEqual(
      rows.map((row) => row.at),
      ["2026-11-03T00:00:00.000Z", "2026-11-02T00:00:00.000Z", "2026-11-01T00:00:00.000Z"],
    );
  });

  it("sends a duplicate once", () => {
    assert.equal(attemptsToPush([attempt(), attempt()]).length, 1);
  });

  it("never exceeds the cap the route enforces", () => {
    const log = Array.from({ length: MAX_ATTEMPTS_PER_PUSH + 40 }, (_, index) =>
      attempt({ at: new Date(Date.UTC(2026, 10, 1, 0, 0, index)).toISOString() }),
    );
    assert.equal(buildSyncPayload([], [], log).attempts.length, MAX_ATTEMPTS_PER_PUSH);
  });
});

describe("mergeAttempts", () => {
  it("adds a row this browser has never seen", () => {
    const merged = mergeAttempts([], [attempt()]);
    assert.equal(merged.added, 1);
    assert.equal(merged.log.length, 1);
  });

  it("does not duplicate a row both sides already hold", () => {
    const merged = mergeAttempts([attempt()], [attempt()]);
    assert.equal(merged.added, 0);
    assert.equal(merged.log.length, 1);
  });

  it("keeps the local rows when the server has nothing", () => {
    const local = [attempt({ at: "2026-11-01T00:00:00.000Z" })];
    const merged = mergeAttempts(local, []);
    assert.equal(merged.added, 0);
    assert.deepEqual(merged.log, local);
  });

  it("is idempotent: merging the same response twice changes nothing", () => {
    const remote = [attempt({ at: "2026-11-01T00:00:00.000Z" }), attempt({ at: "2026-11-02T00:00:00.000Z" })];
    const once = mergeAttempts([], remote);
    const twice = mergeAttempts(once.log, remote);
    assert.equal(twice.added, 0);
    assert.deepEqual(twice.log, once.log);
  });

  it("is commutative: the order the devices synced in does not matter", () => {
    const phone = [attempt({ at: "2026-11-01T00:00:00.000Z", kind: "tone" })];
    const laptop = [attempt({ at: "2026-11-02T00:00:00.000Z", kind: "listening" })];
    const phoneFirst = mergeAttempts(mergeAttempts(phone, laptop).log, []);
    const laptopFirst = mergeAttempts(mergeAttempts(laptop, phone).log, []);
    assert.deepEqual(phoneFirst.log, laptopFirst.log);
  });

  it("returns the log in time order, which every reader assumes", () => {
    const merged = mergeAttempts(
      [attempt({ at: "2026-11-03T00:00:00.000Z" })],
      [attempt({ at: "2026-11-01T00:00:00.000Z" })],
    );
    assert.deepEqual(
      merged.log.map((row) => row.at),
      ["2026-11-01T00:00:00.000Z", "2026-11-03T00:00:00.000Z"],
    );
  });

  it("carries the drill-specific fields, not just the four columns", () => {
    const merged = mergeAttempts(
      [],
      [attempt({ kind: "vocab", rank: 420, correct: false })],
    );
    assert.equal(merged.log[0].rank, 420);
    assert.equal(merged.log[0].correct, false);
  });
});

describe("the server accepts what this browser produces", () => {
  it("every pushed row parses back to itself", () => {
    const rows = attemptsToPush([
      attempt({ kind: "tone", tones: [2, 4] }),
      attempt({ kind: "grammar", point: "g035", exerciseId: "g035-1", mode: "order" }),
      attempt({ kind: "dictation", characters: 8, charactersCorrect: 6 }),
      attempt({ kind: "vocab", rank: 1200 }),
      attempt({ kind: "reading", passageChars: 320, elapsedMs: 215_000 }),
      attempt({ kind: "listening", audio: "recorded" }),
    ]);
    assert.ok(rows.length >= 6);
    for (const row of rows) assert.deepEqual(parseAttemptPush(row), row);
  });

  it("rejects a row whose fingerprint does not match its content", () => {
    const row = attemptToPush(attempt());
    assert.equal(parseAttemptPush({ ...row, fingerprint: "made-up" }), null);
  });

  it("rejects a fingerprint computed over different content", () => {
    const first = attemptToPush(attempt({ kind: "tone", tones: [1] }));
    const second = attemptToPush(attempt({ kind: "tone", tones: [2] }));
    assert.equal(parseAttemptPush({ ...first, fingerprint: second.fingerprint }), null);
  });

  it("rejects a row the log itself would refuse", () => {
    const row = attemptToPush(attempt());
    assert.equal(parseAttemptPush({ ...row, band: 8 }), null, "band 8 is not a band");
    assert.equal(parseAttemptPush({ ...row, kind: "unknown" }), null, "not a drill");
  });

  it("drops an invalid optional field instead of storing it", () => {
    const row = attemptToPush(attempt());
    const parsed = parseAttemptPush({ ...row, payload: { characters: -1 } });
    // The log is deliberately forgiving about an optional field: a drill in
    // development must not lose a learner's answer over it. What must not happen
    // is the bad value reaching storage, where it would be read back by
    // `measureMilestones` as a negative character count.
    assert.ok(parsed);
    assert.equal(parsed.payload.characters, undefined);
    assert.equal(parsed.fingerprint, row.fingerprint);
  });
});

describe("a week offline", () => {
  it("does not lose or duplicate work in either direction", () => {
    const monday = attempt({ at: "2026-11-02T09:00:00.000Z", kind: "tone", tones: [3] });
    const tuesday = attempt({ at: "2026-11-03T09:00:00.000Z", kind: "tone", tones: [4] });
    const wednesday = attempt({ at: "2026-11-04T09:00:00.000Z", kind: "listening" });

    // The phone went offline with Monday; the laptop carried on.
    const phone = [monday];
    const laptop = [monday, tuesday, wednesday];

    // Phone pushes: the server already has two of the three it sends.
    const server = laptop;
    const afterPush = mergeAttempts(server, attemptsToPush(phone).map(attemptFromRow));
    assert.equal(afterPush.added, 0);

    // Phone pulls: it gets the two days it missed, and only those.
    const afterPull = mergeAttempts(phone, server);
    assert.equal(afterPull.added, 2);
    assert.equal(afterPull.log.length, 3);

    // The readers agree afterwards: this is the point of carrying the log.
    assert.deepEqual(weakTones(afterPull.log), weakTones(server));
  });
});

describe("syncSignature", () => {
  /**
   * The flush runs on every tab-hide. Most of those happen when nothing has been
   * learned since the last push, so the signature exists to make "sync when you
   * leave" cost one string comparison rather than one request — and to be certain
   * it does not skip a push that would have carried real work.
   */
  it("is equal for the same content built twice", () => {
    const first = buildSyncPayload([], [], [attempt()]);
    const second = buildSyncPayload([], [], [attempt()]);
    assert.equal(syncSignature(first), syncSignature(second));
  });

  it("changes when a practice row is added", () => {
    const before = buildSyncPayload([], [], [attempt()]);
    const after = buildSyncPayload([], [], [attempt({ at: "2026-11-03T00:00:00.000Z" })]);
    assert.notEqual(syncSignature(before), syncSignature(after));
  });

  it("changes when only a card changes", () => {
    const empty = buildSyncPayload([], [], []);
    const graded = buildSyncPayload([], [reviewCard(new Date("2026-11-02T00:00:00Z"))], []);
    assert.equal(syncSignature(empty), syncSignature(buildSyncPayload([], [], [])));
    assert.notEqual(syncSignature(empty), syncSignature(graded));
  });

  it("is not sensitive to object identity, so a re-read store still compares equal", () => {
    const first = buildSyncPayload([], [], [attempt({ kind: "grammar", point: "g035" })]);
    const reread = JSON.parse(JSON.stringify(first)) as typeof first;
    assert.equal(syncSignature(first), syncSignature(reread));
  });
});

describe("the payload a closing tab can carry", () => {
  /**
   * `keepalive` and `sendBeacon` cap a request body at 64 KiB, and a full deck of
   * 400 cards is already over that. A flush that reused the full payload would
   * fail silently at the one moment it exists for, so this pins the bound with
   * worst-case content rather than trusting the arithmetic.
   */
  const BUDGET = 48 * 1024;

  function worstCase() {
    const log: PracticeAttempt[] = Array.from({ length: 500 }, (_, index) =>
      attempt({
        at: new Date(Date.UTC(2026, 10, 1, 0, 0, 0) + index * 1000).toISOString(),
        kind: "grammar",
        point: `g${String(index).padStart(3, "0")}`,
        exerciseId: `g${String(index).padStart(3, "0")}-001`,
        mode: "order",
        correct: index % 3 === 0,
      }),
    );
    const cards: LocalReviewCard[] = Array.from({ length: 500 }, (_, index) => ({
      ...reviewCard(new Date(Date.UTC(2026, 10, 1, 0, 0, 0) + index * 1000)),
      wordId: `word-${index}`,
      hanzi: "你好世界",
    }));
    return { log, cards };
  }

  it("stays under the keepalive ceiling even with a full deck and a full log", () => {
    const { log, cards } = worstCase();
    const payload = buildFlushPayload([], cards, log, new Date("2026-10-01T00:00:00Z"));
    const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
    assert.ok(bytes < BUDGET, `flush payload was ${bytes} bytes, over the ${BUDGET} budget`);
  });

  it("still carries the newest work, which is the point of the flush", () => {
    const { log } = worstCase();
    const payload = buildFlushPayload([], [], log, null);
    const newest = log[log.length - 1];
    assert.equal(payload.attempts[0].fingerprint, attemptFingerprint(newest));
  });

  it("sends only the cards touched since the last confirmed push", () => {
    const since = new Date("2026-11-01T00:10:00Z");
    const older = reviewCard(new Date("2026-11-01T00:00:00Z"));
    const newer = reviewCard(new Date("2026-11-01T00:20:00Z"));
    const payload = buildFlushPayload([], [older, newer], [], since);
    assert.equal(payload.cards.length, 1);
    assert.equal(payload.cards[0].wordId, newer.wordId);
  });
});

describe("classifyWriteError", () => {
  /**
   * The same request writes three arrays, so one table's absence must not cancel
   * the other two — and above all must not cancel the *pull*. A deployment that
   * is behind the code would otherwise stop carrying anything at all, which is
   * the worst possible failure for the feature.
   */
  it("treats ok as ok", () => {
    assert.deepEqual(classifyWriteError(null, "practice_attempts"), { kind: "ok" });
  });

  it("treats a missing table as unavailable, naming the migration", () => {
    const outcome = classifyWriteError({ code: "42P01", message: "relation does not exist" }, "practice_attempts");
    assert.equal(outcome.kind, "unavailable");
    assert.match(outcome.kind === "unavailable" ? outcome.message : "", /practice_attempts/);
  });

  it("treats an ordinary failure as a failure", () => {
    assert.deepEqual(
      classifyWriteError({ code: "23505", message: "duplicate key" }, "practice_attempts"),
      { kind: "failed" },
    );
  });
});
