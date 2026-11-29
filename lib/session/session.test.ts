import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HskBand } from "@/content/schema";
import type { AtlasPlan } from "@/lib/planner/atlas-plan";
import { composePlan } from "@/lib/planner/compose";
import { composeFallback, composeSession, endCardOf } from "@/lib/session/compose";
import {
  advance,
  attendanceOf,
  closeStaleSession,
  currentStage,
  localDate,
  parseState,
  progressOf,
  shiftDate,
  startSession,
  streakOf,
  verifiedCount,
  type SessionRecord,
} from "@/lib/session/model";
import { readState, saveCurrent, settle, writeState } from "@/lib/session/store";

/** A storage stub: the real thing is a browser global the tests do not have. */
function memoryStorage(): Storage {
  const map = new Map<string, string>();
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

const BAND: HskBand = 1;

function spineFor(options: { due: number; minutes: number; weakTone?: 1 | 2 | 3 | 4 }) {
  return composePlan({
    now: new Date("2026-03-02T09:00:00"),
    band: BAND,
    nextUnit: { id: "hsk1-u004", title: "Ordering at a noodle shop", targetMinutes: 12, band: BAND },
    dueCount: options.due,
    minutesAvailable: options.minutes,
    // Three units in: this helper is a learner mid-course, not on day one.
    completedUnitCount: 3,
    weakTones: options.weakTone ? [options.weakTone] : [],
  });
}

function atlasFor(): AtlasPlan {
  return {
    date: "2026-03-02",
    blocks: [
      {
        id: "milestone:sound.tones-isolated",
        kind: "milestone",
        milestoneId: "sound.tones-isolated",
        domain: "sound",
        title: "Hear the four tones in isolation",
        reason: "Your tone drill accuracy is 62%, so the contrast is not stable yet.",
        evidence: "Score 80% over 30 trials.",
        minutes: 12,
        href: "/drills/tone",
        approximate: false,
        slot: "primary",
      },
    ],
    totalMinutes: 12,
    budgetMinutes: 25,
    frontier: [],
    focus: "sound.tones-isolated",
    summary: "One milestone.",
    warning: null,
  };
}

describe("session composition", () => {
  it("orders the day as retrieval, input, scene, immersion", () => {
    const composed = composeSession({
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
    });
    const kinds = composed.stages.map((stage) => stage.kind);
    assert.equal(kinds[0], "review", "retrieval must come first");
    assert.ok(kinds.indexOf("lesson") < kinds.indexOf("drill"), "the lesson precedes the scene");
    assert.ok(composed.stages.every((stage) => stage.href.startsWith("/")), "every stage is playable");
  });

  it("never exceeds the budget", () => {
    for (const minutes of [2, 5, 10, 25, 45, 60, 120]) {
      const composed = composeSession({
        spine: spineFor({ due: 40, minutes }),
        atlas: atlasFor(),
        minutesAvailable: minutes,
      });
      const total = composed.stages.reduce((sum, stage) => sum + stage.minutes, 0);
      assert.ok(total <= composed.budgetMinutes, `${minutes} min budget produced ${total} min of stages`);
    }
  });

  it("keeps retrieval even when the budget is tiny", () => {
    const composed = composeSession({
      spine: spineFor({ due: 30, minutes: 10 }),
      atlas: atlasFor(),
      minutesAvailable: 6,
    });
    assert.ok(composed.stages.some((stage) => stage.kind === "review"));
  });

  it("drops stages it cannot afford instead of shrinking them", () => {
    const composed = composeSession({
      spine: spineFor({ due: 0, minutes: 20 }),
      atlas: atlasFor(),
      minutesAvailable: 20,
    });
    assert.ok(composed.stages.every((stage) => stage.minutes >= 3));
  });

  it("always produces at least one stage, even with no plan at all", () => {
    const empty = composePlan({
      now: new Date("2026-03-02T09:00:00"),
      band: BAND,
      nextUnit: null,
      dueCount: 0,
      minutesAvailable: 10,
    });
    const composed = composeSession({ spine: empty, atlas: null, minutesAvailable: 10 });
    assert.ok(composed.stages.length >= 1, "an empty day is a dead end");
    assert.ok(composed.stages[0].href.startsWith("/"));
  });
});

describe("the two-minute fallback", () => {
  it("is one thing, not a short version of everything", () => {
    const fallback = composeFallback({ band: BAND, dueCount: 12, minutesAvailable: 3 });
    assert.equal(fallback.stages.length, 1);
    assert.equal(fallback.stages[0].kind, "review");
    assert.ok(fallback.stages[0].minutes <= 3);
  });

  it("has something to do when no cards are due", () => {
    const fallback = composeFallback({ band: BAND, dueCount: 0, minutesAvailable: 3 });
    assert.equal(fallback.stages.length, 1);
    assert.match(fallback.stages[0].href, /^\/drills\/tone/);
  });
});

describe("session lifecycle", () => {
  it("advances to the end and closes itself", () => {
    const composed = composeSession({
      spine: spineFor({ due: 10, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    let session = startSession({ stages: composed.stages, budgetMinutes: 25 });

    let guard = 0;
    while (currentStage(session) && guard < 20) {
      session = advance(session, "done");
      guard += 1;
    }

    assert.ok(session.finishedAt, "the last stage closes the session");
    assert.equal(progressOf(session).done, composed.stages.length);
  });

  it("counts a skip as an outcome, not an absence", () => {
    const composed = composeSession({
      spine: spineFor({ due: 10, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    let session = startSession({ stages: composed.stages, budgetMinutes: 25 });
    session = advance(session, "skipped");
    assert.equal(session.completed[0].outcome, "skipped");
    assert.equal(progressOf(session).done, 1, "a skip moves the cursor");
  });

  it("closes yesterday's session instead of resuming it", () => {
    const composed = composeSession({
      spine: spineFor({ due: 10, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    const yesterday = new Date("2026-03-01T09:00:00");
    const session = advance(startSession({ stages: composed.stages, budgetMinutes: 25, now: yesterday }), "done", yesterday);

    const { kept, closed } = closeStaleSession(session, "2026-03-02");
    assert.equal(kept, null);
    assert.ok(closed?.finishedAt, "an abandoned session is closed at its last activity");
  });
});

describe("streak", () => {
  const finished = (date: string): Pick<SessionRecord, "date" | "finishedAt"> => ({
    date,
    finishedAt: `${date}T10:00:00.000Z`,
  });

  it("counts consecutive days ending today", () => {
    const streak = streakOf([finished("2026-03-01"), finished("2026-03-02")], "2026-03-02");
    assert.equal(streak.days, 2);
    assert.equal(streak.atRisk, false);
    assert.equal(streak.repaired, 0);
  });

  it("keeps the streak alive but at risk before today's session", () => {
    const streak = streakOf([finished("2026-02-28"), finished("2026-03-01")], "2026-03-02");
    assert.equal(streak.days, 2);
    assert.equal(streak.atRisk, true);
  });

  it("bridges exactly one missed day and says so", () => {
    const streak = streakOf(
      [finished("2026-02-27"), finished("2026-02-28"), finished("2026-03-02")],
      "2026-03-02",
    );
    assert.equal(streak.days, 3);
    assert.equal(streak.repaired, 1, "a bridged day must not be presented as consecutive");
  });

  it("ends after two missed days", () => {
    const streak = streakOf([finished("2026-02-27"), finished("2026-02-28")], "2026-03-02");
    assert.equal(streak.days, 0);
    assert.equal(streak.sinceLast, 2);
  });

  it("is zero for a learner who has never finished a session", () => {
    assert.equal(streakOf([], "2026-03-02").days, 0);
  });
});

describe("end card", () => {
  it("reports a short day honestly", () => {
    const card = endCardOf({
      done: 1,
      total: 4,
      minutes: 6,
      firstWinTitle: "Clear 7 due cards",
      failed: null,
      weakTone: null,
      tomorrowTitle: "Ordering at a noodle shop",
      streakDays: 3,
      repaired: 0,
    });
    assert.match(card.headline, /1 of 4/);
    assert.match(card.win, /Clear 7 due cards/);
    assert.match(card.tomorrow, /Ordering at a noodle shop/);
  });

  it("puts the regression in the fix slot ahead of a weak tone", () => {
    const card = endCardOf({
      done: 4,
      total: 4,
      minutes: 25,
      firstWinTitle: "x",
      failed: "Hear the four tones in isolation",
      weakTone: "3",
      tomorrowTitle: "Ordering at a noodle shop",
      streakDays: 4,
      repaired: 1,
    });
    assert.match(card.fix ?? "", /regressed/);
    assert.match(card.tomorrow, /4 days/);
    assert.match(card.tomorrow, /bridged/);
  });

  it("says 'stage' when there is one of them", () => {
    const card = endCardOf({
      done: 1,
      total: 1,
      minutes: 3,
      firstWinTitle: "Two minutes of tone pairs, HSK 1",
      failed: null,
      weakTone: null,
      tomorrowTitle: "First words 1",
      streakDays: 1,
      repaired: 0,
    });
    assert.match(card.headline, /1 of 1 stage,/);
    assert.doesNotMatch(card.headline, /stages/);
  });

  it("does not invent a fix when there is no evidence", () => {
    const card = endCardOf({
      done: 2,
      total: 2,
      minutes: 12,
      firstWinTitle: null,
      failed: null,
      weakTone: null,
      tomorrowTitle: null,
      streakDays: 1,
      repaired: 0,
    });
    assert.equal(card.fix, null);
  });
});

/**
 * The S4 exit gate.
 *
 * Seven consecutive simulated days, each one composed from that day's evidence,
 * run to completion, persisted and re-read from storage. The failure this
 * catches is a day that composes but cannot be finished — or that finishes but
 * cannot be resumed — which is what "no dead ends" means.
 */
describe("seven days", () => {
  it("produces seven runnable, resumable sessions", () => {
    const storage = memoryStorage();
    let state = readState(storage);
    const start = new Date(2026, 2, 2, 8, 30); // local, not UTC

    for (let day = 0; day < 7; day += 1) {
      const now = new Date(start);
      now.setDate(start.getDate() + day);
      const today = localDate(now);

      state = settle(state, today, storage);
      assert.equal(state.current, null, `day ${day + 1} must not inherit yesterday's session`);

      const composed = composeSession({
        spine: spineFor({ due: 18, minutes: 25, weakTone: 3 }),
        atlas: atlasFor(),
        minutesAvailable: 25,
      });
      assert.ok(composed.stages.length > 0, `day ${day + 1} composed an empty session`);

      let session = startSession({ stages: composed.stages, budgetMinutes: 25, now });
      state = saveCurrent(state, session, storage);

      // Reload before doing anything: the cursor has to survive it.
      state = readState(storage);
      assert.equal(state.current?.stages.length, composed.stages.length, `day ${day + 1} lost its stages`);

      // Finish the first stage, reload again mid-session.
      session = advance(state.current!, "done", now);
      state = saveCurrent(state, session, storage);
      state = readState(storage);
      assert.equal(progressOf(state.current!).done, 1, `day ${day + 1} lost its progress`);

      // Finish the rest.
      while (currentStage(session)) session = advance(session, "done", now);
      state = saveCurrent(state, session, storage);
      assert.ok(session.finishedAt, `day ${day + 1} could not be finished`);

      const card = endCardOf({
        done: progressOf(session).done,
        total: progressOf(session).total,
        minutes: progressOf(session).minutesDone,
        firstWinTitle: session.stages[0]?.title ?? null,
        failed: null,
        weakTone: "3",
        tomorrowTitle: "Ordering at a noodle shop",
        streakDays: streakOf(attendanceOf(state), today).days,
        repaired: 0,
      });
      assert.ok(card.win.length > 0, `day ${day + 1} produced no win`);
      assert.ok(card.tomorrow.length > 0, `day ${day + 1} gave no next move`);
    }

    const streak = streakOf(attendanceOf(state), localDate(new Date(2026, 2, 8, 20, 0)));
    assert.equal(streak.days, 7, "seven days of finished sessions should read as a seven-day streak");
    assert.equal(streak.repaired, 0);
  });

  it("survives a missed day via the fallback, and reports the bridge", () => {
    const storage = memoryStorage();
    let state = readState(storage);
    const base = new Date(2026, 3, 1, 9, 0);

    // Day 1 and 2 done.
    for (let day = 0; day < 2; day += 1) {
      const now = new Date(base);
      now.setDate(base.getDate() + day);
      state = settle(state, localDate(now), storage);
      const fallback = composeFallback({ band: BAND, dueCount: 4, minutesAvailable: 3 });
      let session = startSession({ stages: fallback.stages, budgetMinutes: 3, now, fallback: true });
      while (currentStage(session)) session = advance(session, "done", now);
      state = saveCurrent(state, session, storage);
    }

    // Day 3 missed entirely. Day 4 is the two-minute fallback.
    const day4 = new Date(base);
    day4.setDate(base.getDate() + 3);
    state = settle(state, localDate(day4), storage);
    const fallback = composeFallback({ band: BAND, dueCount: 4, minutesAvailable: 3 });
    let session = startSession({ stages: fallback.stages, budgetMinutes: 3, now: day4, fallback: true });
    while (currentStage(session)) session = advance(session, "done", day4);
    state = saveCurrent(state, session, storage);

    const streak = streakOf(attendanceOf(state), localDate(day4));
    assert.equal(streak.days, 3, "two done days plus today");
    assert.equal(streak.repaired, 1, "the missed day is bridged, not hidden");
  });
});

describe("provenance", () => {
  it("separates stages confirmed by their own record from self-reports", () => {
    const composed = composeSession({
      spine: spineFor({ due: 10, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    let session = startSession({ stages: composed.stages, budgetMinutes: 25 });
    session = advance(session, "done", new Date(), "evidence");
    session = advance(session, "done", new Date(), "self");

    const counts = verifiedCount(session);
    assert.equal(counts.verified, 1);
    assert.equal(counts.self, 1);
  });

  it("reads a record written before provenance existed as self-reported", () => {
    const state = parseState(
      JSON.stringify({
        current: {
          date: "2026-03-02",
          startedAt: "2026-03-02T09:00:00.000Z",
          finishedAt: "2026-03-02T09:10:00.000Z",
          fallback: false,
          budgetMinutes: 25,
          stages: [
            { id: "a", kind: "lesson", title: "A", reason: "r", minutes: 5, href: "/hsk/unit/hsk1-u001", required: false },
          ],
          completed: [{ id: "a", at: "2026-03-02T09:05:00.000Z", outcome: "done", minutes: 5 }],
        },
        history: [],
      }),
    );
    assert.ok(state.current);
    assert.equal(verifiedCount(state.current).self, 1);
    assert.equal(verifiedCount(state.current).verified, 0);
  });
});

describe("storage", () => {
  it("round-trips a session through a reload", () => {
    const storage = memoryStorage();
    const composed = composeSession({
      spine: spineFor({ due: 9, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    const session = startSession({ stages: composed.stages, budgetMinutes: 25 });
    saveCurrent(readState(storage), session, storage);

    const reloaded = readState(storage);
    assert.equal(reloaded.current?.date, session.date);
    assert.deepEqual(reloaded.current?.stages, session.stages);
  });

  it("treats a corrupt store as no session rather than crashing", () => {
    const storage = memoryStorage();
    storage.setItem("dao.session.v1", "{not json");
    assert.equal(readState(storage).current, null);
    storage.setItem("dao.session.v1", JSON.stringify({ current: { date: "nope" } }));
    assert.equal(readState(storage).current, null);
  });

  it("rejects a stage with no destination, which would be a dead end", () => {
    const state = parseState(
      JSON.stringify({
        current: {
          date: "2026-03-02",
          startedAt: "2026-03-02T09:00:00.000Z",
          finishedAt: null,
          fallback: false,
          budgetMinutes: 25,
          stages: [{ id: "x", kind: "lesson", title: "x", reason: "x", minutes: 5, href: "", required: true }],
          completed: [],
        },
      }),
    );
    assert.equal(state.current, null);
  });

  it("keeps a finished session as today's so the end card survives a reload", () => {
    const storage = memoryStorage();
    const composed = composeSession({
      spine: spineFor({ due: 5, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    let session = startSession({ stages: composed.stages, budgetMinutes: 25 });
    while (currentStage(session)) session = advance(session, "done");
    saveCurrent(readState(storage), session, storage);

    const reloaded = readState(storage);
    assert.ok(reloaded.current?.finishedAt, "the finished session is still readable");
    assert.equal(reloaded.history.length, 0, "it is not history until the day rolls over");
  });
});

describe("local dates", () => {
  it("uses the learner's calendar day, not UTC", () => {
    // 08:30 in Beijing on 2 March is 00:30 UTC — the same day either way — but
    // 23:30 local is already the next day in UTC. The local answer is the one
    // a streak must use.
    const late = new Date(2026, 2, 2, 23, 30);
    assert.equal(localDate(late), "2026-03-02");
  });

  it("shifts across a month boundary", () => {
    assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
    assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
  });
});

describe("immersion and the short day", () => {
  it("includes immersion on a twenty-minute day, after the scene", () => {
    const composed = composeSession({
      spine: spineFor({ due: 0, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    const kinds = composed.stages.map((stage) => stage.kind);
    assert.ok(kinds.includes("immersion"), "a 25-minute day can afford five minutes of input");
    assert.ok(kinds.indexOf("immersion") > kinds.indexOf("drill"), "input comes after the scene");
  });

  it("does not tour on the first day, even with time to spare", () => {
    // Day one is tones, the first unit, and then speaking. Five minutes of
    // native material a beginner understands none of is not input.
    const firstDay = composePlan({
      now: new Date("2026-03-02T09:00:00"),
      band: BAND,
      nextUnit: { id: "hsk1-u001", title: "First class", targetMinutes: 10, band: BAND },
      dueCount: 0,
      minutesAvailable: 25,
    });
    const composed = composeSession({ spine: firstDay, minutesAvailable: 25 });
    const kinds = composed.stages.map((stage) => stage.kind);
    assert.equal(composed.stages[0]?.id, "first-sounds");
    assert.equal(kinds.includes("immersion"), false, "day one does not tour");
    assert.ok(kinds.includes("lesson"), "day one still teaches");
  });

  it("does not tour on a ten-minute day", () => {
    const composed = composeSession({
      spine: spineFor({ due: 0, minutes: 10 }),
      atlas: atlasFor(),
      minutesAvailable: 10,
    });
    assert.ok(!composed.stages.some((stage) => stage.kind === "immersion"));
  });
});
