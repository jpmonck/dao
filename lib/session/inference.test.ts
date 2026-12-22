import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { inferStage, MIN_DRILL_ATTEMPTS, watchRule } from "@/lib/session/inference";
import type { SessionStage } from "@/lib/session/model";

function memoryStorage(seed: Record<string, unknown> = {}): Storage {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(seed)) map.set(key, JSON.stringify(value));
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  } as Storage;
}

function stage(overrides: Partial<SessionStage>): SessionStage {
  return {
    id: "s",
    kind: "drill",
    title: "Stage",
    reason: "Because.",
    minutes: 5,
    href: "/drills/tone",
    required: false,
    ...overrides,
  };
}

const SINCE = new Date("2026-03-02T09:00:00.000Z");
const AFTER = "2026-03-02T09:05:00.000Z";
const BEFORE = "2026-03-02T08:55:00.000Z";
const NOW = new Date("2026-03-02T09:10:00.000Z");

/** The stored shape is flat; `readLocalReviewCards` re-nests it. */
function reviewCard(id: string, lastReview: string | null) {
  return {
    wordId: id,
    hanzi: "好",
    pinyin: "hǎo",
    gloss: "good",
    band: 1,
    unitId: "hsk1-u001",
    due: "2026-03-05T00:00:00.000Z",
    stability: 1,
    difficulty: 5,
    elapsedDays: 0,
    scheduledDays: 1,
    reps: 1,
    lapses: 0,
    state: "review",
    lastReview,
  };
}

function practice(kind: string, at: string, correct = true) {
  return { at, kind, band: 1, correct };
}

describe("the review stage watches graded cards", () => {
  it("completes when a card was graded after the stage began", () => {
    const storage = memoryStorage({ "dao.review.v1": [reviewCard("w1", AFTER)] });
    const result = inferStage(stage({ kind: "review", href: "/review" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /1 card graded/);
  });

  it("does not complete from a card graded before the stage began", () => {
    const storage = memoryStorage({ "dao.review.v1": [reviewCard("w1", BEFORE)] });
    const result = inferStage(stage({ kind: "review", href: "/review" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, false);
  });

  it("does not treat opening the page as work — only grading counts", () => {
    const storage = memoryStorage({ "dao.review.v1": [reviewCard("w1", null)] });
    assert.equal(inferStage(stage({ kind: "review", href: "/review" }), { since: SINCE, now: NOW, storage }).done, false);
  });
});

describe("the lesson stage watches the unit record", () => {
  it("completes when the unit is finished after the stage became current", () => {
    const storage = memoryStorage({
      "dao.units.v1": ["hsk1-u004"],
      "dao.units-at.v1": { "hsk1-u004": AFTER },
    });
    const result = inferStage(stage({ kind: "lesson", href: "/hsk/unit/hsk1-u004" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /unit was finished/i);
    assert.doesNotMatch(result.why ?? "", /hsk1-u004/);
  });

  it("does not complete from a unit finished before the stage became current", () => {
    // The defect: a unit completed last week satisfied today's lesson the
    // instant the session loaded, because the check had no time window.
    const storage = memoryStorage({
      "dao.units.v1": ["hsk1-u004"],
      "dao.units-at.v1": { "hsk1-u004": BEFORE },
    });
    assert.equal(
      inferStage(stage({ kind: "lesson", href: "/hsk/unit/hsk1-u004" }), { since: SINCE, now: NOW, storage }).done,
      false,
    );
  });

  it("does not claim work it cannot time: a completion with no recorded time is not done", () => {
    // Written before this browser kept times. The unit is complete, but it
    // cannot be placed in this window, so the runner leaves the stage open.
    const storage = memoryStorage({ "dao.units.v1": ["hsk1-u004"] });
    const result = inferStage(stage({ kind: "lesson", href: "/hsk/unit/hsk1-u004" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, false);
    assert.equal(result.observable, true);
  });

  it("does not complete for a different unit", () => {
    const storage = memoryStorage({
      "dao.units.v1": ["hsk1-u003"],
      "dao.units-at.v1": { "hsk1-u003": AFTER },
    });
    assert.equal(
      inferStage(stage({ kind: "lesson", href: "/hsk/unit/hsk1-u004" }), { since: SINCE, now: NOW, storage }).done,
      false,
    );
  });
});

describe("the drill stage counts answered items", () => {
  const drill = stage({ kind: "drill", href: "/drills/tone?band=1" });

  it("does not complete on one answered item", () => {
    const storage = memoryStorage({ "dao.practice.v1": [practice("tone", AFTER)] });
    assert.equal(inferStage(drill, { since: SINCE, now: NOW, storage }).done, false);
  });

  it("completes after enough items", () => {
    const storage = memoryStorage({
      "dao.practice.v1": Array.from({ length: MIN_DRILL_ATTEMPTS }, () => practice("tone", AFTER)),
    });
    const result = inferStage(drill, { since: SINCE, now: NOW, storage });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", new RegExp(`${MIN_DRILL_ATTEMPTS} questions`));
  });

  it("ignores a different drill's evidence", () => {
    const storage = memoryStorage({
      "dao.practice.v1": Array.from({ length: 6 }, () => practice("grammar", AFTER)),
    });
    assert.equal(inferStage(drill, { since: SINCE, now: NOW, storage }).done, false);
  });

  it("ignores attempts from before the stage began", () => {
    const storage = memoryStorage({
      "dao.practice.v1": Array.from({ length: 6 }, () => practice("tone", BEFORE)),
    });
    assert.equal(inferStage(drill, { since: SINCE, now: NOW, storage }).done, false);
  });
});

describe("the tutor stage watches graded responses", () => {
  it("completes on two responses", () => {
    const storage = memoryStorage({
      "dao:tutor-attempts:v1": [
        { hanzi: "好", pinyin: "hao3", tones: [3], correct: true, at: SINCE.getTime() + 60_000 },
        { hanzi: "你", pinyin: "ni3", tones: [3], correct: false, at: SINCE.getTime() + 90_000 },
      ],
    });
    const result = inferStage(stage({ kind: "tutor", href: "/tutors" }), { since: SINCE, now: NOW, storage });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /2 responses/);
  });

  it("does not complete on one", () => {
    const storage = memoryStorage({
      "dao:tutor-attempts:v1": [{ hanzi: "好", pinyin: "hao3", tones: [3], correct: true, at: SINCE.getTime() + 60_000 }],
    });
    assert.equal(inferStage(stage({ kind: "tutor", href: "/tutors" }), { since: SINCE, now: NOW, storage }).done, false);
  });

  it("watches spoken lines when the stage opens the speaking loop", () => {
    // The daily speaking block points at /speaking, whose evidence is a
    // `speaking` row in the practice log — the same record that moves
    // speaking.survival.
    const storage = memoryStorage({
      "dao.practice.v1": [
        { at: AFTER, kind: "speaking", band: 1, correct: true, point: "conversation", exerciseId: "hsk1-u001.1" },
        { at: AFTER, kind: "speaking", band: 1, correct: false, point: "conversation", exerciseId: "hsk1-u001.2" },
      ],
    });
    const result = inferStage(stage({ kind: "tutor", href: "/speaking?band=1" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /2 spoken lines/);
    assert.match(watchRule(stage({ kind: "tutor", href: "/speaking?band=1" })), /spoken lines/);
  });

  it("does not count spoken lines from before the stage began", () => {
    const storage = memoryStorage({
      "dao.practice.v1": [
        { at: BEFORE, kind: "speaking", band: 1, correct: true, point: "conversation", exerciseId: "hsk1-u001.1" },
        { at: BEFORE, kind: "speaking", band: 1, correct: true, point: "conversation", exerciseId: "hsk1-u001.2" },
      ],
    });
    assert.equal(
      inferStage(stage({ kind: "tutor", href: "/speaking?band=1" }), { since: SINCE, now: NOW, storage }).done,
      false,
    );
  });
});

describe("the handwriting stage watches the writing canvas", () => {
  function writingRecord(at: string, passes = 1) {
    return { passes, attempts: passes, lastAt: Date.parse(at) };
  }

  it("completes after three characters are attempted in the window", () => {
    const storage = memoryStorage({
      "dao.writing.v1": {
        一: writingRecord(AFTER),
        二: writingRecord(AFTER),
        三: writingRecord(AFTER),
      },
    });
    const result = inferStage(stage({ kind: "drill", href: "/write" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /3 characters/);
    assert.match(watchRule(stage({ kind: "drill", href: "/write" })), /characters written/);
  });

  it("does not count characters written before the stage began", () => {
    const storage = memoryStorage({
      "dao.writing.v1": {
        一: writingRecord(BEFORE),
        二: writingRecord(BEFORE),
        三: writingRecord(BEFORE),
      },
    });
    const result = inferStage(stage({ kind: "drill", href: "/write" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, false);
    assert.equal(result.observable, true);
  });

  it("does not treat opening the canvas as work — only attempts count", () => {
    const storage = memoryStorage({
      "dao.writing.v1": { 一: { passes: 0, attempts: 0, lastAt: Date.parse(AFTER) } },
    });
    const result = inferStage(stage({ kind: "drill", href: "/write" }), {
      since: SINCE,
      now: NOW,
      storage,
    });
    assert.equal(result.done, false);
  });
});

describe("stages the runner cannot see", () => {
  it("does not claim to watch immersion", () => {
    const storage = memoryStorage();
    const result = inferStage(stage({ kind: "immersion", href: "/immerse" }), { since: SINCE, now: NOW, storage });
    assert.equal(result.done, false);
    assert.equal(result.observable, false);
    assert.match(watchRule(stage({ kind: "immersion", href: "/immerse" })), /Nothing records this/);
  });

  it("never infers from an empty clock window", () => {
    const storage = memoryStorage({
      "dao.practice.v1": Array.from({ length: 6 }, () => practice("tone", AFTER)),
    });
    const result = inferStage(stage({ kind: "drill" }), { since: NOW, now: NOW, storage });
    assert.equal(result.done, false, "a stage that just became current has no window yet");
  });

  it("survives a corrupt store", () => {
    const storage = memoryStorage();
    storage.setItem("dao.practice.v1", "{not json");
    storage.setItem("dao.tutor-attempts.v1", "[]");
    const result = inferStage(stage({ kind: "drill" }), { since: SINCE, now: NOW, storage });
    assert.equal(result.done, false);
  });
});

describe("the rule text", () => {
  it("names a rule for every kind", () => {
    for (const kind of ["review", "lesson", "drill", "tutor", "immersion"] as const) {
      assert.ok(watchRule(stage({ kind })).length > 0);
    }
  });
});
