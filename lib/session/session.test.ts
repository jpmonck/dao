import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HskBand } from "@/content/schema";
import { getUnit, getWordsForUnit } from "@/lib/content/load";
import type { PracticeAttempt } from "@/lib/drills/local-log";
import { markUnitComplete, onUnitCompleted } from "@/lib/hsk/local-progress";
import type { AtlasPlan } from "@/lib/planner/atlas-plan";
import { composePlan } from "@/lib/planner/compose";
import {
  dueLocalReviewCards,
  NEW_CARDS_PER_DAY,
  readLocalReviewCards,
  seedUnitIntoReview,
} from "@/lib/review/local";
import { SPEAKING_CONVERSATION_POINT } from "@/lib/speaking/constants";
import { SPEAKING_REPAIR_KEY } from "@/lib/speaking/repair";
import {
  SPEAKING_REPAIR_WINDOW_DAYS,
  bandOfUnit,
  readSpeakingRepairWarmup,
  speakingRepairIsRecent,
  spokenInLog,
  type SpeakingRepairWarmup,
} from "@/lib/speaking/repair-store";
import type { SpeakingRepair } from "@/lib/speaking/score";
import { composeFallback, composeSession, endCardOf } from "@/lib/session/compose";
import { inferStage } from "@/lib/session/inference";
import {
  advance,
  attendanceOf,
  closeStaleSession,
  currentStage,
  localDate,
  parseState,
  progressOf,
  shiftDate,
  sinceOf,
  startSession,
  streakOf,
  verifiedCount,
  type SessionRecord,
} from "@/lib/session/model";
import { readState, saveCurrent, settle, writeState } from "@/lib/session/store";
import { recordUnitCompletion } from "@/lib/session/unit-clock";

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

describe("the default day contains speaking", () => {
  it("a Band 1 learner's 25-minute day has production and keeps retrieval", () => {
    // The regression: the default budget never produced a speaking block at
    // any band, because speaking was scheduled last and needed eight spare
    // minutes. Review is the retention floor and must survive the fix.
    const spine = composePlan({
      now: new Date("2026-03-02T09:00:00"),
      band: 1,
      nextUnit: { id: "hsk1-u004", title: "Ordering at a noodle shop", targetMinutes: 10, band: 1 },
      dueCount: NEW_CARDS_PER_DAY,
      minutesAvailable: 25,
      completedUnitCount: 3,
    });
    const composed = composeSession({ spine, atlas: atlasFor(), minutesAvailable: 25, repair: null });
    const kinds = composed.stages.map((stage) => stage.kind);

    assert.ok(kinds.includes("review"), "retention must not be starved by speaking");
    assert.ok(kinds.includes("tutor"), "a default day must contain production");
    assert.ok(kinds.indexOf("review") < kinds.indexOf("tutor"), "retrieval still opens the day");
    assert.ok(totalMinutes(composed) <= 25);

    const speaking = composed.stages.find((stage) => stage.kind === "tutor");
    // The href carries the unit the learner is on, not just the band: the loop
    // orders the band's scenes by nearness to it, so a first-week learner opens
    // on a scene they can nearly read instead of one from unit seventeen. The
    // loop is still the thing that records evidence for speaking.survival.
    assert.equal(
      speaking?.href,
      "/speaking?band=1&unit=hsk1-u004",
      "speaking must open the loop that records evidence for speaking.survival, at the learner's unit",
    );
  });

  it("even the first day, with a clean backlog, is not silent", () => {
    const spine = composePlan({
      now: new Date("2026-03-02T09:00:00"),
      band: 1,
      nextUnit: { id: "hsk1-u001", title: "First class", targetMinutes: 10, band: 1 },
      dueCount: 0,
      minutesAvailable: 25,
      completedUnitCount: 0,
    });
    const composed = composeSession({ spine, atlas: atlasFor(), minutesAvailable: 25, repair: null });
    assert.equal(composed.stages[0]?.id, "first-sounds");
    assert.ok(
      composed.stages.some((stage) => stage.kind === "tutor"),
      "day one is where a learner's speaking habit either starts or does not",
    );
    assert.ok(totalMinutes(composed) <= 25);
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
      state = saveCurrent(state, session, storage).state;

      // Reload before doing anything: the cursor has to survive it.
      state = readState(storage);
      assert.equal(state.current?.stages.length, composed.stages.length, `day ${day + 1} lost its stages`);

      // Finish the first stage, reload again mid-session.
      session = advance(state.current!, "done", now);
      state = saveCurrent(state, session, storage).state;
      state = readState(storage);
      assert.equal(progressOf(state.current!).done, 1, `day ${day + 1} lost its progress`);

      // Finish the rest.
      while (currentStage(session)) session = advance(session, "done", now);
      state = saveCurrent(state, session, storage).state;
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
      state = saveCurrent(state, session, storage).state;
    }

    // Day 3 missed entirely. Day 4 is the two-minute fallback.
    const day4 = new Date(base);
    day4.setDate(base.getDate() + 3);
    state = settle(state, localDate(day4), storage);
    const fallback = composeFallback({ band: BAND, dueCount: 4, minutesAvailable: 3 });
    let session = startSession({ stages: fallback.stages, budgetMinutes: 3, now: day4, fallback: true });
    while (currentStage(session)) session = advance(session, "done", day4);
    state = saveCurrent(state, session, storage).state;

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

  it("reports a refused write instead of claiming the session was recorded", () => {
    const refusing = {
      ...memoryStorage(),
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as Storage;
    const composed = composeSession({
      spine: spineFor({ due: 3, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    const session = startSession({ stages: composed.stages, budgetMinutes: 25 });
    const result = saveCurrent(readState(refusing), session, refusing);
    assert.equal(result.saved, false);
    assert.equal(result.state.current?.date, session.date, "the in-memory cursor still works");
    assert.equal(readState(refusing).current, null, "nothing was persisted");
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
  it("includes immersion on a twenty-minute day, after the work", () => {
    const composed = composeSession({
      spine: spineFor({ due: 0, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    });
    const kinds = composed.stages.map((stage) => stage.kind);
    assert.ok(kinds.includes("immersion"), "a 25-minute day can afford five minutes of input");
    const speaking = kinds.indexOf("tutor");
    assert.ok(speaking >= 0, "the same day must contain production");
    assert.ok(kinds.indexOf("immersion") > speaking, "input comes after the work");
    assert.equal(kinds.at(-1), "immersion");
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

// ---------------------------------------------------------------------------
// The speaking repair, carried into the next day
// ---------------------------------------------------------------------------

const REPAIR_NOW = new Date("2026-11-30T09:00:00.000Z");

const REPAIR: SpeakingRepair = {
  at: "2026-11-29T10:00:00.000Z",
  exchangeId: "hsk1-u001#2",
  unitId: "hsk1-u001",
  hanzi: "是，我是学生。",
  pinyin: "shì，wǒ shì xué sheng。",
  en: "Yes, I'm a student.",
  why: "The recogniser heard 「今天我学生」 instead of 「是，我是学生。」",
  tones: [2, 4],
};

function repairStorage(overrides: Record<string, unknown> = {}): Storage {
  const storage = memoryStorage();
  storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify({ ...REPAIR, ...overrides }));
  return storage;
}

function spokenRow(overrides: Partial<PracticeAttempt> = {}): PracticeAttempt {
  return {
    at: "2026-11-29T09:58:00.000Z",
    kind: "speaking",
    band: 1,
    correct: false,
    point: SPEAKING_CONVERSATION_POINT,
    exerciseId: REPAIR.exchangeId,
    ...overrides,
  };
}

function warmupOf(storage: Storage, log: PracticeAttempt[] = []): SpeakingRepairWarmup {
  const warmup = readSpeakingRepairWarmup({ now: REPAIR_NOW, storage, log });
  assert.ok(warmup, "expected a fresh repair");
  return warmup;
}

/** A mid-course day with a short lesson, so there is slack at 10 and 25 minutes. */
function slackSpine(minutes: number) {
  return composePlan({
    now: new Date("2026-03-02T09:00:00"),
    band: BAND,
    nextUnit: { id: "hsk1-u004", title: "Ordering at a noodle shop", targetMinutes: 4, band: BAND },
    dueCount: 0,
    minutesAvailable: minutes,
    completedUnitCount: 1,
  });
}

function totalMinutes(composed: { stages: Array<{ minutes: number }> }): number {
  return composed.stages.reduce((sum, stage) => sum + stage.minutes, 0);
}

describe("the speaking repair in the daily session", () => {
  it("is byte-identical to the old plan when no repair is stored", () => {
    const input = {
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
    };
    const empty = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: memoryStorage(),
      log: [],
    });
    assert.equal(empty, null);
    assert.deepEqual(composeSession({ ...input, repair: empty }), composeSession(input));
  });

  it("opens the day before review when the repair was spoken", () => {
    const warmup = warmupOf(repairStorage(), [spokenRow()]);
    const composed = composeSession({
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
      repair: warmup,
    });

    assert.equal(composed.stages[0]?.id, "speaking-repair");
    assert.equal(composed.stages[0]?.kind, "drill");
    assert.equal(composed.stages[0]?.href, "/speaking?band=1");
    assert.equal(composed.stages[0]?.minutes, 3);
    assert.equal(composed.stages[1]?.kind, "review", "the warm-up runs before the review block");
    assert.match(composed.stages[0]?.title ?? "", /是，我是学生。/);
    assert.match(composed.stages[0]?.reason ?? "", /spoken loop/);
    assert.match(composed.stages[0]?.reason ?? "", /recogniser/);
    assert.ok(totalMinutes(composed) <= composed.budgetMinutes);
  });

  it("presents a typed rehearsal as practice, not as a measured failure", () => {
    const warmup = warmupOf(repairStorage({ typed: true }), []);
    assert.equal(warmup.origin, "typed");

    const composed = composeSession({
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
      repair: warmup,
    });
    const stage = composed.stages[0];
    assert.equal(stage?.id, "speaking-repair");
    assert.match(stage?.title ?? "", /typed/);
    assert.match(stage?.reason ?? "", /You typed/);
    assert.match(stage?.reason ?? "", /no speaking result was measured/);
    assert.match(stage?.reason ?? "", /practice, not a correction/);
    assert.doesNotMatch(
      stage?.reason ?? "",
      /recogniser/i,
      "a rehearsal must not borrow the language of a measured speaking failure",
    );
  });

  it("does not assert typing when the origin is simply unrecorded", () => {
    const warmup = warmupOf(repairStorage(), []);
    assert.equal(warmup.origin, "unrecorded");

    const composed = composeSession({
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
      repair: warmup,
    });
    const stage = composed.stages[0];
    assert.match(stage?.title ?? "", /no spoken result/i);
    assert.match(stage?.reason ?? "", /No spoken result is recorded/);
    assert.match(stage?.reason ?? "", /practice, not a correction/);
    assert.doesNotMatch(stage?.reason ?? "", /You typed/, "unknown is not the same as typed");
    assert.doesNotMatch(stage?.reason ?? "", /recogniser/i);
  });

  it("keeps every stage when there is room for the warm-up", () => {
    const input = {
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
    };
    const base = composeSession({ ...input, repair: null });
    const composed = composeSession({ ...input, repair: warmupOf(repairStorage(), [spokenRow()]) });
    assert.deepEqual(
      composed.stages.slice(1).map((stage) => stage.id),
      base.stages.map((stage) => stage.id),
      "the warm-up is added, never swapped for another stage",
    );
  });

  it("skips at ten minutes when the day has no slack", () => {
    const input = {
      spine: spineFor({ due: 20, minutes: 10 }),
      atlas: atlasFor(),
      minutesAvailable: 10,
    };
    const base = composeSession({ ...input, repair: null });
    const composed = composeSession({ ...input, repair: warmupOf(repairStorage(), [spokenRow()]) });
    assert.ok(!composed.stages.some((stage) => stage.id === "speaking-repair"));
    assert.deepEqual(composed.stages.map((stage) => stage.id), base.stages.map((stage) => stage.id));
    assert.equal(totalMinutes(composed), totalMinutes(base));
    assert.ok(composed.dropped.some((entry) => /warm-up/.test(entry.reason)));
  });

  it("keeps the speaking block when a warm-up would displace it", () => {
    // The warm-up is added only out of slack. Now that a ten-minute day has a
    // speaking block, the slack is gone, and the warm-up says so instead of
    // pushing production out.
    const input = {
      spine: slackSpine(10),
      atlas: atlasFor(),
      minutesAvailable: 10,
    };
    const base = composeSession({ ...input, repair: null });
    const composed = composeSession({ ...input, repair: warmupOf(repairStorage(), [spokenRow()]) });
    assert.ok(base.stages.some((stage) => stage.kind === "tutor"), "the day has production");
    assert.deepEqual(composed.stages.map((stage) => stage.id), base.stages.map((stage) => stage.id));
    assert.equal(totalMinutes(composed), totalMinutes(base));
    assert.ok(composed.dropped.some((entry) => /warm-up/.test(entry.reason)));
  });

  it("fits at twenty-five minutes when the day leaves room", () => {
    const composed = composeSession({
      spine: slackSpine(25),
      atlas: null,
      minutesAvailable: 25,
      repair: warmupOf(repairStorage(), [spokenRow()]),
    });
    assert.equal(composed.stages[0]?.id, "speaking-repair");
    assert.ok(totalMinutes(composed) <= 25);
  });

  it("does not fit when the day is full to the minute", () => {
    const input = {
      spine: spineFor({ due: 20, minutes: 25 }),
      atlas: atlasFor(),
      minutesAvailable: 25,
    };
    const base = composeSession({ ...input, repair: null });
    const composed = composeSession({ ...input, repair: warmupOf(repairStorage(), [spokenRow()]) });
    assert.ok(!composed.stages.some((stage) => stage.id === "speaking-repair"));
    assert.deepEqual(composed.stages.map((stage) => stage.id), base.stages.map((stage) => stage.id));
    assert.ok(totalMinutes(composed) <= 25);
  });

  it("fits at forty-five minutes", () => {
    const composed = composeSession({
      spine: slackSpine(45),
      atlas: atlasFor(),
      minutesAvailable: 45,
      repair: warmupOf(repairStorage(), [spokenRow()]),
    });
    assert.equal(composed.stages[0]?.id, "speaking-repair");
    assert.ok(totalMinutes(composed) <= 45);
  });

  it("does not resurrect a stale repair", () => {
    const staleStorage = repairStorage({ at: "2026-11-20T10:00:00.000Z" });
    const stale = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: staleStorage,
      log: [spokenRow({ at: "2026-11-20T09:58:00.000Z" })],
    });
    assert.equal(stale, null);

    const input = {
      spine: spineFor({ due: 20, minutes: 45 }),
      atlas: atlasFor(),
      minutesAvailable: 45,
    };
    assert.deepEqual(
      composeSession({ ...input, repair: stale }),
      composeSession({ ...input, repair: null }),
    );
  });
});

describe("the repair reader", () => {
  it("returns nothing when the key was never written", () => {
    assert.equal(
      readSpeakingRepairWarmup({ now: REPAIR_NOW, storage: memoryStorage(), log: [] }),
      null,
    );
  });

  it("does not throw without a browser store", () => {
    assert.equal(readSpeakingRepairWarmup({ now: REPAIR_NOW }), null);
    assert.doesNotThrow(() => readSpeakingRepairWarmup());
  });

  it("treats corrupt JSON and the wrong shape as no repair", () => {
    const corrupt = memoryStorage();
    corrupt.setItem(SPEAKING_REPAIR_KEY, "{not json");
    assert.equal(readSpeakingRepairWarmup({ now: REPAIR_NOW, storage: corrupt, log: [] }), null);

    const array = memoryStorage();
    array.setItem(SPEAKING_REPAIR_KEY, JSON.stringify([REPAIR]));
    assert.equal(readSpeakingRepairWarmup({ now: REPAIR_NOW, storage: array, log: [] }), null);

    const noLine = repairStorage({ hanzi: "" });
    assert.equal(readSpeakingRepairWarmup({ now: REPAIR_NOW, storage: noLine, log: [] }), null);
  });

  it("tolerates an older payload whose tones are missing or unusable", () => {
    const warmup = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: repairStorage({ tones: "not-an-array" }),
      log: [],
    });
    assert.ok(warmup);
    assert.deepEqual(warmup.repair.tones, []);
  });

  it("survives a storage that throws instead of returning the repair", () => {
    const hostile = memoryStorage();
    hostile.getItem = () => {
      throw new Error("storage blocked");
    };
    assert.equal(readSpeakingRepairWarmup({ now: REPAIR_NOW, storage: hostile, log: [] }), null);
  });

  it("reports the band, the age, and a conservative origin", () => {
    const warmup = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: repairStorage(),
      log: [],
    });
    assert.ok(warmup);
    assert.equal(warmup.band, 1);
    assert.equal(warmup.ageDays, 0, "less than 24 hours is day zero");
    assert.equal(
      warmup.origin,
      "unrecorded",
      "without positive spoken evidence it must not be presented as a measured failure",
    );
  });

  it("keeps a repair inside three days and drops one outside", () => {
    assert.equal(speakingRepairIsRecent({ at: "2026-11-27T09:00:01.000Z" }, REPAIR_NOW), true);
    assert.equal(speakingRepairIsRecent({ at: "2026-11-27T08:59:59.000Z" }, REPAIR_NOW), false);
    assert.equal(SPEAKING_REPAIR_WINDOW_DAYS, 3);
  });

  it("rejects a timestamp far in the future but tolerates a little skew", () => {
    assert.equal(speakingRepairIsRecent({ at: "2026-12-02T09:00:00.000Z" }, REPAIR_NOW), false);
    assert.equal(speakingRepairIsRecent({ at: "2026-11-30T09:01:00.000Z" }, REPAIR_NOW), true);
  });

  it("does not borrow another line's spoken attempt", () => {
    const warmup = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: repairStorage(),
      log: [spokenRow({ exerciseId: "hsk1-u001#3" })],
    });
    assert.equal(warmup?.origin, "unrecorded");
  });

  it("does not match a spoken row from a different sitting", () => {
    const warmup = readSpeakingRepairWarmup({
      now: REPAIR_NOW,
      storage: repairStorage(),
      log: [spokenRow({ at: "2026-11-29T09:00:00.000Z" })],
    });
    assert.equal(warmup?.origin, "unrecorded");
  });

  it("matches the exact exchange and only the conversation point", () => {
    assert.equal(spokenInLog(REPAIR, [spokenRow()]), true);
    assert.equal(spokenInLog(REPAIR, [spokenRow({ exerciseId: "hsk1-u001#3" })]), false);
    assert.equal(spokenInLog(REPAIR, [spokenRow({ point: "intelligibility" })]), false);
  });

  it("reads the band and refuses anything it cannot trust", () => {
    assert.equal(bandOfUnit("hsk1-u001"), 1);
    assert.equal(bandOfUnit("hsk7-u120"), 7);
    assert.equal(bandOfUnit("hsk8-u001"), null);
    assert.equal(bandOfUnit("hello"), null);
  });
});

// ---------------------------------------------------------------------------
// The defect this closes: lessons never became review cards
// ---------------------------------------------------------------------------

describe("lesson completion seeds review", () => {
  const NOW = new Date("2026-03-02T09:00:00");
  const TOMORROW = new Date("2026-03-03T09:00:00");

  it("a learner who completed one unit gets a review stage in the composed day", () => {
    const storage = memoryStorage();
    const unit = getUnit("hsk1-u001");
    assert.ok(unit, "the test depends on real unit content");
    const words = getWordsForUnit(unit.id).map((word) => ({
      id: word.id,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      gloss: word.meanings[0] ?? "",
      band: word.band,
      unitId: word.unitId,
    }));

    // Complete the unit the way the page does: mark progress, let the handoff
    // seed the unit's words, and then look at tomorrow with nothing else done.
    const unsubscribe = onUnitCompleted((unitId) => {
      if (unitId === unit.id) seedUnitIntoReview(unitId, words, storage, NOW);
    });
    try {
      markUnitComplete(unit.id, storage);
    } finally {
      unsubscribe();
    }

    const due = dueLocalReviewCards(readLocalReviewCards(storage), TOMORROW).length;
    assert.ok(due > 0, "completion must create cards that become due");

    const spine = composePlan({
      now: TOMORROW,
      band: BAND,
      nextUnit: { id: "hsk1-u002", title: "Unit two", targetMinutes: 10, band: BAND },
      dueCount: due,
      minutesAvailable: 25,
      completedUnitCount: 1,
    });
    const composed = composeSession({
      spine,
      atlas: atlasFor(),
      minutesAvailable: 25,
      repair: null,
    });

    assert.ok(
      composed.stages.some((stage) => stage.kind === "review"),
      "the day must open on the cards lesson completion created",
    );
    assert.ok(totalMinutes(composed) <= 25);
  });

  it("keeps the review stage for a single day's batch, not only a large backlog", () => {
    const spine = composePlan({
      now: NOW,
      band: BAND,
      nextUnit: { id: "hsk1-u002", title: "Unit two", targetMinutes: 10, band: BAND },
      dueCount: NEW_CARDS_PER_DAY,
      minutesAvailable: 25,
      completedUnitCount: 1,
    });
    const composed = composeSession({
      spine,
      atlas: atlasFor(),
      minutesAvailable: 25,
      repair: null,
    });
    assert.equal(composed.stages[0]?.kind, "review");
    assert.ok(totalMinutes(composed) <= 25);
  });
});

describe("the lesson window", () => {
  const today = new Date("2026-03-02T09:00:00.000Z");
  const later = new Date("2026-03-02T09:10:00.000Z");

  function lessonSession(storage: Storage) {
    const composed = composeSession({
      spine: composePlan({
        now: today,
        band: BAND,
        nextUnit: { id: "hsk1-u004", title: "Unit four", targetMinutes: 10, band: BAND },
        dueCount: 0,
        minutesAvailable: 25,
        completedUnitCount: 3,
      }),
      atlas: null,
      minutesAvailable: 25,
      repair: null,
    });
    return startSession({ stages: composed.stages, budgetMinutes: 25, now: today });
  }

  it("does not check today's lesson off from a unit finished before the session began", () => {
    // Defect 1 re-offered a finished unit; the old lesson rule then read the
    // unit id alone and closed the stage instantly. With the band hand-off
    // fixed, that combination is gone — and the window closes it directly too.
    const storage = memoryStorage();
    storage.setItem("dao.units.v1", JSON.stringify(["hsk1-u004"]));
    recordUnitCompletion("hsk1-u004", new Date("2026-02-27T09:00:00.000Z"), storage);

    const session = lessonSession(storage);
    const stage = session.stages.find((entry) => entry.kind === "lesson");
    assert.ok(stage, "the day has a lesson");

    const result = inferStage(stage, { since: sinceOf(session), now: later, storage });
    assert.equal(result.done, false, "a unit finished last week is not today's work");
  });

  it("checks it off when the lesson is finished during the session", () => {
    const storage = memoryStorage();
    storage.setItem("dao.units.v1", JSON.stringify(["hsk1-u004"]));
    const session = lessonSession(storage);

    recordUnitCompletion("hsk1-u004", new Date("2026-03-02T09:04:00.000Z"), storage);

    const stage = session.stages.find((entry) => entry.kind === "lesson");
    assert.ok(stage);
    const result = inferStage(stage, { since: sinceOf(session), now: later, storage });
    assert.equal(result.done, true);
    assert.match(result.why ?? "", /finished during this session/);
  });
});

describe("more than one unit in a session", () => {
  const lessons = [
    { id: "hsk1-u002", title: "Unit two", targetMinutes: 10, band: BAND },
    { id: "hsk1-u003", title: "Unit three", targetMinutes: 10, band: BAND },
    { id: "hsk1-u004", title: "Unit four", targetMinutes: 10, band: BAND },
    { id: "hsk1-u005", title: "Unit five", targetMinutes: 10, band: BAND },
  ];

  function spine(minutes: number, dueCount: number, units: number) {
    return composePlan({
      now: new Date("2026-03-02T09:00:00"),
      band: BAND,
      nextUnit: lessons[0],
      nextUnits: lessons.slice(0, units),
      dueCount,
      minutesAvailable: minutes,
      completedUnitCount: 1,
    });
  }

  function day(minutes: number, dueCount: number, units = 4) {
    return composeSession({
      spine: spine(minutes, dueCount, units),
      atlas: atlasFor(),
      minutesAvailable: minutes,
      repair: null,
    });
  }

  it("schedules the second unit at 45 minutes with no backlog", () => {
    const composed = day(45, 0);
    const lessonStages = composed.stages.filter((stage) => stage.kind === "lesson");
    assert.equal(lessonStages.length, 2, "45 minutes has room for a second lesson");
    assert.equal(lessonStages[1]?.href, "/hsk/unit/hsk1-u003");
    assert.ok(totalMinutes(composed) <= 45);
  });

  it("keeps the second unit adjacent to the first, not after speaking", () => {
    const composed = day(45, 0);
    const kinds = composed.stages.map((stage) => stage.kind);
    const first = kinds.indexOf("lesson");
    assert.equal(kinds[first + 1], "lesson");
  });

  it("does not add a second unit when review already uses the time", () => {
    const composed = day(45, 40);
    assert.equal(composed.stages.filter((stage) => stage.kind === "lesson").length, 1);
    assert.ok(
      composed.dropped.some((entry) => /Another unit/.test(entry.reason)),
      "the unit that did not fit must be reported, not hidden",
    );
  });

  it("never adds a second unit at ten or twenty-five minutes", () => {
    for (const minutes of [10, 25]) {
      const composed = day(minutes, 0);
      assert.equal(
        composed.stages.filter((stage) => stage.kind === "lesson").length,
        1,
        `${minutes} minutes should still teach one unit`,
      );
      assert.ok(totalMinutes(composed) <= minutes);
    }
  });

  it("never exceeds the preset and never removes an existing stage", () => {
    for (const minutes of [10, 25, 45]) {
      for (const due of [0, 40]) {
        const single = day(minutes, due, 1);
        const multi = day(minutes, due, 4);
        const ids = new Set(multi.stages.map((stage) => stage.id));
        for (const stage of single.stages) {
          assert.ok(ids.has(stage.id), `${minutes} min / ${due} due lost ${stage.id}`);
        }
        assert.ok(
          totalMinutes(multi) <= minutes,
          `${minutes} min / ${due} due composed ${totalMinutes(multi)} minutes`,
        );
      }
    }
  });
});
