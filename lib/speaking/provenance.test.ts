import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  isStorableId,
  readPracticeLog,
  recordPracticeAttempt,
  type PracticeAttempt,
} from "@/lib/drills/local-log";
import { composePlan } from "@/lib/planner/compose";
import { composeSession } from "@/lib/session/compose";
import { SPEAKING_CONVERSATION_POINT } from "./constants";
import { buildSpeakingPlan } from "./plan";
import { SPEAKING_REPAIR_KEY, readSpeakingRepair, saveSpeakingRepair } from "./repair";
import { readSpeakingRepairWarmup } from "./repair-store";
import { scoreLoop, type SpokenOutcome } from "./score";
import type { LoopVerdict, SpeakingExchange } from "./types";

/**
 * The bug these pin: exchange ids used to be `<unitId>#<turnIndex>`, and the
 * practice log's `isStorableId` whitelist rejects `#`. A real spoken attempt
 * was stored with no `exerciseId`, so the repair reader could never tie the
 * scorecard back to the line and every real repair downgraded to `unrecorded`.
 *
 * These tests run the real path — plan → practice log → scorecard → saved
 * repair → warm-up — rather than each module in isolation, because the failure
 * lived in the seam between them.
 */

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function captureWarnings(run: () => void): string[] {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (message?: unknown) => {
    warnings.push(String(message));
  };
  try {
    run();
  } finally {
    console.warn = original;
  }
  return warnings;
}

const NOW = new Date("2026-11-30T09:00:00.000Z");

function outcomeOf(
  exchange: SpeakingExchange,
  verdict: LoopVerdict,
  typed = false,
): SpokenOutcome {
  return {
    exchangeId: exchange.id,
    unitId: exchange.unitId,
    promptHanzi: exchange.promptHanzi,
    promptPinyin: exchange.promptPinyin,
    expectedHanzi: exchange.expectedHanzi,
    expectedPinyin: exchange.expectedPinyin,
    expectedEn: exchange.expectedEn,
    verdict,
    transcript: verdict === "empty" ? "" : "是我是学",
    attempt: 1,
    typed,
    failedCharacters: [],
    failedTones: [],
  };
}

/** A mid-course day with a short lesson, so a three-minute warm-up fits at 45. */
function slackSpine() {
  return composePlan({
    now: new Date("2026-03-02T09:00:00"),
    band: 1,
    nextUnit: { id: "hsk1-u004", title: "Ordering at a noodle shop", targetMinutes: 4, band: 1 },
    dueCount: 0,
    minutesAvailable: 45,
    completedUnitCount: 1,
  });
}

const LEGACY_REPAIR = {
  at: "2026-11-29T10:00:00.000Z",
  exchangeId: "hsk1-u001#4",
  unitId: "hsk1-u001",
  hanzi: "是，我是学生。",
  pinyin: "shì，wǒ shì xué sheng。",
  en: "Yes, I'm a student.",
  why: "The recogniser heard 「今天我学生」 instead of 「是，我是学生。」",
  tones: [2, 4],
};

function spokenRow(exerciseId: string): PracticeAttempt {
  return {
    at: "2026-11-29T09:58:00.000Z",
    kind: "speaking",
    band: 1,
    correct: false,
    point: SPEAKING_CONVERSATION_POINT,
    exerciseId,
  };
}

describe("speaking exchange ids survive storage", () => {
  it("spells every published id so the practice log can keep it", () => {
    for (const seed of [1, 2, 3]) {
      for (const exchange of buildSpeakingPlan({ band: 1, seed }).exchanges) {
        assert.equal(exchange.id.includes("#"), false, exchange.id);
        assert.match(exchange.id, /^hsk[1-7]-u\d{3}\.\d+$/);
        assert.ok(isStorableId(exchange.id), `${exchange.id} would be dropped by the practice log`);
      }
    }
  });

  it("keeps a spoken row's exerciseId and warns about nothing", () => {
    const storage = memoryStorage();
    const exchange = buildSpeakingPlan({ band: 1, seed: 1 }).exchanges[0]!;

    const warnings = captureWarnings(() => {
      recordPracticeAttempt(
        {
          at: NOW.toISOString(),
          kind: "speaking",
          band: 1,
          correct: false,
          point: SPEAKING_CONVERSATION_POINT,
          exerciseId: exchange.id,
        },
        storage,
      );
    });

    assert.deepEqual(warnings, [], "a `.` id must not emit a dropped-exerciseId warning");
    assert.equal(readPracticeLog(storage).at(-1)?.exerciseId, exchange.id);
  });

  it("carries a real spoken failure from the loop to the /today warm-up", () => {
    const storage = memoryStorage();
    const plan = buildSpeakingPlan({ band: 1, seed: 1 });
    const exchange = plan.exchanges[0]!;
    const at = NOW.toISOString();

    const warnings = captureWarnings(() => {
      recordPracticeAttempt(
        {
          at,
          kind: "speaking",
          band: 1,
          correct: false,
          point: SPEAKING_CONVERSATION_POINT,
          exerciseId: exchange.id,
        },
        storage,
      );
    });
    assert.deepEqual(warnings, []);

    const card = scoreLoop({
      exchanges: plan.exchanges,
      outcomes: [outcomeOf(exchange, "unclear")],
      at,
    });
    assert.ok(card.repair, "a real miss leaves a repair");
    assert.equal(card.repair!.exchangeId, exchange.id);
    assert.equal(card.repair!.typed, false, "the writer must record that it was spoken");

    saveSpeakingRepair(card.repair!, storage);
    const payload = JSON.parse(storage.getItem(SPEAKING_REPAIR_KEY)!) as Record<string, unknown>;
    assert.equal(payload.exchangeId, exchange.id);
    assert.equal(payload.typed, false);

    const warmup = readSpeakingRepairWarmup({
      now: new Date(NOW.getTime() + 60_000),
      storage,
    });
    assert.ok(warmup);
    assert.equal(warmup!.origin, "spoken");

    // The provenance reaches the copy, not just the type.
    const composed = composeSession({
      spine: slackSpine(),
      minutesAvailable: 45,
      repair: warmup,
    });
    assert.equal(composed.stages[0]?.id, "speaking-repair");
    assert.match(composed.stages[0]?.reason ?? "", /Your last spoken loop did not resolve/);
    assert.doesNotMatch(composed.stages[0]?.reason ?? "", /practice, not a correction/);
  });

  it("records a typed rehearsal as typed, so it says practice", () => {
    const storage = memoryStorage();
    const exchange = buildSpeakingPlan({ band: 1, seed: 1 }).exchanges[0]!;
    const card = scoreLoop({
      exchanges: [exchange],
      outcomes: [outcomeOf(exchange, "unclear", true)],
      at: NOW.toISOString(),
    });
    assert.ok(card.repair);
    saveSpeakingRepair(card.repair!, storage);

    const warmup = readSpeakingRepairWarmup({ now: NOW, storage, log: [] });
    assert.equal(warmup?.origin, "typed");
    assert.equal(warmup?.repair.typed, true);
  });

  it("still rejects a `#` id at the practice log boundary", () => {
    // The fix is the id, not a wider whitelist: another caller cannot smuggle
    // `#` into a localStorage key.
    const storage = memoryStorage();
    const warnings = captureWarnings(() => {
      recordPracticeAttempt(
        {
          at: NOW.toISOString(),
          kind: "speaking",
          band: 1,
          correct: false,
          point: SPEAKING_CONVERSATION_POINT,
          exerciseId: "hsk1-u001#4",
        },
        storage,
      );
    });

    assert.equal(readPracticeLog(storage).at(-1)?.exerciseId, undefined);
    assert.match(warnings[0] ?? "", /dropped exerciseId "hsk1-u001#4"/);
  });
});

describe("legacy speaking repair ids", () => {
  it("reads a `#` repair as the current `.` spelling", () => {
    const storage = memoryStorage();
    storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify(LEGACY_REPAIR));
    assert.equal(readSpeakingRepair(storage)?.exchangeId, "hsk1-u001.4");
  });

  it("matches a `#` repair to a `.` practice row instead of dropping it", () => {
    const storage = memoryStorage();
    storage.setItem(SPEAKING_REPAIR_KEY, JSON.stringify(LEGACY_REPAIR));

    const warmup = readSpeakingRepairWarmup({
      now: NOW,
      storage,
      log: [spokenRow("hsk1-u001.4")],
    });

    assert.ok(warmup, "an outstanding repair must survive the upgrade");
    assert.equal(warmup!.repair.exchangeId, "hsk1-u001.4");
    assert.equal(warmup!.origin, "spoken");
  });
});
