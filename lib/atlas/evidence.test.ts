import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { vocabPoint, type PracticeAttempt } from "@/lib/drills/local-log";
import { SPEAKING_CONVERSATION_POINT } from "@/lib/speaking/constants";
import type { WritingProgress } from "@/lib/writing/curriculum";
import { MILESTONES } from "./milestones";
import { composeAtlasPlan } from "@/lib/planner/atlas-plan";
import {
  ASPECT_POINT_IDS,
  ATLAS_EVIDENCE_KEY,
  clearEvidence,
  measureMilestones,
  parseEvidence,
  readEvidence,
  recordEvidence,
  resolveEvidence,
  standingOf,
  type EvidenceRecord,
} from "./evidence";

/** Minimal in-memory Storage, including the failure modes a browser has. */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("quota exceeded");
    this.map.set(key, value);
  }
}

function attempt(kind: PracticeAttempt["kind"], correct: boolean, at = "2026-11-28T09:00:00.000Z"): PracticeAttempt {
  return { kind, correct, band: 2, at };
}

function toneRun(total: number, correct: number): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => attempt("tone", index < correct));
}

function dictationRun(lines: number, characters: number, charactersCorrect: number): PracticeAttempt[] {
  return Array.from({ length: lines }, () => ({
    ...attempt("dictation", charactersCorrect === characters),
    characters,
    charactersCorrect,
  }));
}

/** The milestones the app can measure from drill evidence today. */
const MEASURABLE = [
  "sound.tones-isolated",
  "listening.slow",
  "grammar.aspect",
  "grammar.core",
  "writing.type",
  "script.char-100",
  "script.char-600",
  "script.write-300",
] as const;

const T0 = "2026-11-28T09:00:00.000Z";
const T1 = "2026-11-28T10:00:00.000Z";

function record(
  milestoneId: string,
  status: "passed" | "failed",
  at = T0,
): EvidenceRecord {
  return {
    milestoneId,
    status,
    at,
    source: "self",
    measurement: status === "passed" ? "Did it in a tutor session." : "Could not do it.",
  };
}

describe("parsing", () => {
  it("drops malformed records instead of throwing", () => {
    const raw = JSON.stringify([
      record("sound.tones-isolated", "passed"),
      { milestoneId: "x" },
      { ...record("y", "passed"), status: "maybe" },
      { ...record("z", "passed"), source: "vibes" },
      { ...record("w", "passed"), at: "not a date" },
      null,
      "nope",
    ]);
    const parsed = parseEvidence(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].milestoneId, "sound.tones-isolated");
  });

  it("survives corrupt and non-array payloads", () => {
    assert.deepEqual(parseEvidence("{not json"), []);
    assert.deepEqual(parseEvidence('{"a":1}'), []);
    assert.deepEqual(parseEvidence(null), []);
  });

  it("truncates an absurd measurement rather than storing a novel", () => {
    const parsed = parseEvidence(
      JSON.stringify([record("sound.tones-isolated", "passed")].map((entry) => ({
        ...entry,
        measurement: "x".repeat(1000),
      }))),
    );
    assert.equal(parsed[0].measurement.length, 240);
  });
});

describe("storage", () => {
  it("round-trips and refuses to lose a drill to a full disk", () => {
    const storage = new MemoryStorage();
    recordEvidence(record("sound.tones-isolated", "passed"), storage);
    assert.equal(readEvidence(storage).length, 1);

    storage.failWrites = true;
    assert.doesNotThrow(() => recordEvidence(record("lexicon.500", "passed"), storage));
    assert.equal(readEvidence(storage).length, 1, "failed write must not corrupt the store");
  });

  it("clears cleanly", () => {
    const storage = new MemoryStorage();
    recordEvidence(record("sound.tones-isolated", "passed"), storage);
    clearEvidence(storage);
    assert.deepEqual(readEvidence(storage), []);
    assert.equal(storage.getItem(ATLAS_EVIDENCE_KEY), null);
  });

  it("caps history without losing the newest record", () => {
    const storage = new MemoryStorage();
    for (let index = 0; index < 520; index += 1) {
      recordEvidence(
        { ...record("sound.tones-isolated", "passed"), at: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString() },
        storage,
      );
    }
    const stored = readEvidence(storage);
    assert.equal(stored.length, 500);
    const last = stored[stored.length - 1];
    assert.equal(last.at, new Date(Date.UTC(2026, 0, 1, 0, 8, 39)).toISOString());
  });
});

describe("resolution", () => {
  it("lets a later failure undo a pass", () => {
    const latest = resolveEvidence([
      record("sound.tones-isolated", "passed", T0),
      record("sound.tones-isolated", "failed", T1),
    ]);
    assert.equal(latest.get("sound.tones-isolated")?.status, "failed");
  });

  it("lets a later pass end a repair", () => {
    const latest = resolveEvidence([
      record("sound.tones-isolated", "failed", T0),
      record("sound.tones-isolated", "passed", T1),
    ]);
    assert.equal(latest.get("sound.tones-isolated")?.status, "passed");
  });

  it("breaks ties towards the record appended last", () => {
    const latest = resolveEvidence([
      record("sound.tones-isolated", "passed", T0),
      record("sound.tones-isolated", "failed", T0),
    ]);
    assert.equal(latest.get("sound.tones-isolated")?.status, "failed");
  });

  it("ignores milestones that do not exist", () => {
    const standing = standingOf([
      record("sound.tones-isolated", "passed"),
      record("sound.invented", "passed"),
    ]);
    assert.equal(standing.cleared, 1);
    assert.equal(standing.total, MILESTONES.length);
    assert.ok(!standing.passed.has("sound.invented"));
  });

  it("counts per domain consistently with the total", () => {
    const standing = standingOf([
      record("sound.tones-isolated", "passed"),
      record("script.char-100", "passed"),
      record("lexicon.500", "failed"),
    ]);
    const summed = Object.values(standing.byDomain).reduce((sum, row) => sum + row.cleared, 0);
    assert.equal(summed, standing.cleared);
    assert.equal(standing.cleared, 2);
    assert.deepEqual(standing.failed, ["lexicon.500"]);
    assert.equal(standing.byDomain.sound.cleared, 1);
    assert.equal(standing.byDomain.sound.total, 4);
  });
});

describe("measured signals", () => {
  it("says nothing before there is enough evidence", () => {
    assert.deepEqual(measureMilestones(toneRun(29, 29)), []);
  });

  it("passes tone perception at the stated threshold", () => {
    const records = measureMilestones(toneRun(40, 33));
    assert.equal(records.length, 1);
    assert.equal(records[0].milestoneId, "sound.tones-isolated");
    assert.equal(records[0].status, "passed");
    assert.match(records[0].measurement, /83%/);
    assert.match(records[0].measurement, /single-voice proxy/i);
  });

  it("fails it only when the signal is decisively bad", () => {
    const nearMiss = measureMilestones(toneRun(40, 26));
    assert.deepEqual(nearMiss, [], "a near miss is not a failure");

    const bad = measureMilestones(toneRun(40, 18));
    assert.equal(bad[0]?.status, "failed");
    assert.match(bad[0].measurement, /chance/);
  });

  it("measures slow listening separately from tone", () => {
    const records = measureMilestones([
      ...toneRun(30, 30),
      ...Array.from({ length: 20 }, (_, index) => attempt("listening", index < 17)),
    ]);
    const listening = records.find((entry) => entry.milestoneId === "listening.slow");
    assert.ok(listening);
    assert.equal(listening!.status, "passed");
    assert.equal(listening!.source, "listening-drill");
  });

  it("passes six-talker tone identification only on four-option trials", () => {
    // 24 trials = four tones x six recorded voices, at 21/24 (87.5%).
    const attempts = Array.from({ length: 24 }, (_, index) => ({
      ...attempt("tone", index < 21),
      point: "tones.talkers",
      talker: `voice-${index % 6}`,
      tones: [(index % 4) + 1],
    }));
    const records = measureMilestones(attempts);
    const talkers = records.find((entry) => entry.milestoneId === "sound.tones-talkers");
    assert.ok(talkers, "expected sound.tones-talkers to be measured");
    assert.equal(talkers!.status, "passed");
    assert.equal(talkers!.source, "tone-voices-drill");
    assert.match(talkers!.measurement, /6 recorded voices/);

    // The single-voice milestone must not be fed by these trials: they are a
    // different test, with a different guessing floor.
    const isolated = records.find((entry) => entry.milestoneId === "sound.tones-isolated");
    assert.equal(isolated, undefined);
  });

  it("will not pass six talkers on one voice repeated", () => {
    const attempts = Array.from({ length: 24 }, () => ({
      ...attempt("tone", true),
      point: "tones.talkers",
      talker: "voice-1",
    }));
    const records = measureMilestones(attempts);
    assert.equal(
      records.find((entry) => entry.milestoneId === "sound.tones-talkers"),
      undefined,
    );
  });

  it("fails six-talker tone identification near the four-option floor", () => {
    const attempts = Array.from({ length: 24 }, (_, index) => ({
      ...attempt("tone", index < 8),
      point: "tones.talkers",
      talker: `voice-${index % 6}`,
    }));
    const records = measureMilestones(attempts);
    const talkers = records.find((entry) => entry.milestoneId === "sound.tones-talkers");
    assert.ok(talkers);
    assert.equal(talkers!.status, "failed");
    assert.match(talkers!.measurement, /25%/);
  });

  it("measures listening on recorded dialogue, not on the browser's voice", () => {
    // A synthesised clip is whatever Mandarin voice the operating system ships,
    // so the same learner can pass on one laptop and fail on another. Once
    // enough recorded lines exist, only those decide the milestone.
    const records = measureMilestones([
      ...Array.from({ length: 20 }, (_, index) => ({
        ...attempt("listening", false),
        audio: "synth" as const,
      })),
      ...Array.from({ length: 20 }, (_, index) => ({
        ...attempt("listening", index < 18),
        audio: "recorded" as const,
      })),
    ]);
    const listening = records.find((entry) => entry.milestoneId === "listening.slow");
    assert.ok(listening);
    assert.equal(listening!.status, "passed");
    assert.match(listening!.measurement, /recorded dialogue/);
    assert.doesNotMatch(listening!.measurement, /synthesis/);
  });

  it("says so when the only listening evidence came from synthesis", () => {
    const records = measureMilestones(
      Array.from({ length: 20 }, (_, index) => ({
        ...attempt("listening", index < 18),
        audio: "synth" as const,
      })),
    );
    const listening = records.find((entry) => entry.milestoneId === "listening.slow");
    assert.ok(listening);
    assert.equal(listening!.status, "passed");
    // The pass stands -- the learner did answer 18 of 20 -- but the record must
    // not read as if they had done it on the course's own recordings.
    assert.match(listening!.measurement, /synthesis/);
  });

  it("does not invent evidence for milestones it cannot test", () => {
    const records = measureMilestones(toneRun(200, 200));
    for (const entry of records) {
      assert.ok(
        MEASURABLE.includes(entry.milestoneId as (typeof MEASURABLE)[number]),
        `${entry.milestoneId} is not measured by this app yet`,
      );
    }
  });

  it("measures characters written from dictation, not items", () => {
    // 150 characters is the milestone's own number. Ten short perfect lines are
    // not the same as ten long ones, so the count has to be characters.
    const records = measureMilestones(dictationRun(10, 20, 19));
    const writing = records.find((entry) => entry.milestoneId === "writing.type");
    assert.ok(writing, "expected writing.type evidence");
    assert.equal(writing!.status, "passed");
    assert.equal(writing!.source, "dictation-drill");
    assert.match(writing!.measurement, /190 of 200 characters/);
  });

  it("says nothing about writing below 150 characters of dictation", () => {
    const records = measureMilestones(dictationRun(10, 14, 14));
    assert.equal(records.find((entry) => entry.milestoneId === "writing.type"), undefined);
  });

  it("states that self-correction is not measured", () => {
    const records = measureMilestones(dictationRun(10, 20, 18));
    const writing = records.find((entry) => entry.milestoneId === "writing.type");
    assert.ok(writing);
    assert.match(writing!.measurement, /self-correction/i);
  });

  it("fails dictation only when most characters are wrong", () => {
    const nearMiss = measureMilestones(dictationRun(10, 20, 14));
    assert.equal(nearMiss.find((entry) => entry.milestoneId === "writing.type"), undefined);

    const bad = measureMilestones(dictationRun(10, 20, 8));
    const writing = bad.find((entry) => entry.milestoneId === "writing.type");
    assert.equal(writing?.status, "failed");
  });

  it("does not count a dictation item without character counts", () => {
    // Older log rows, or a drill that recorded only correctness, must not be
    // silently treated as perfect.
    const records = measureMilestones([
      ...Array.from({ length: 40 }, () => attempt("dictation", true)),
    ]);
    assert.equal(records.find((entry) => entry.milestoneId === "writing.type"), undefined);
  });

  function writingRun(learned: number, passes = 2): WritingProgress {
    const progress: WritingProgress = {};
    for (let index = 0; index < learned; index += 1) {
      progress[String.fromCharCode(0x4e00 + index)] = {
        passes,
        attempts: passes,
        lastAt: Date.parse(T0),
      };
    }
    return progress;
  }

  it("measures 300 handwriting characters learned on two passes", () => {
    const records = measureMilestones([], new Date(T1), writingRun(300));
    const writing = records.find((entry) => entry.milestoneId === "script.write-300");
    assert.ok(writing, "expected script.write-300 evidence");
    assert.equal(writing!.status, "passed");
    assert.equal(writing!.source, "handwriting");
    assert.match(writing!.measurement, /300 characters/);
    // The canvas grades shape only; the record must not imply stroke order or
    // dictation were checked.
    assert.match(writing!.measurement, /stroke order/i);
    assert.match(writing!.measurement, /dictation/i);
  });

  it("needs 300 characters and two passes each before write-300 clears", () => {
    const short = measureMilestones([], new Date(T1), writingRun(299));
    assert.equal(short.find((entry) => entry.milestoneId === "script.write-300"), undefined);

    // One pass is a lucky hand, not memory: 300 single-pass characters do not count.
    const onePass = measureMilestones([], new Date(T1), writingRun(300, 1));
    assert.equal(onePass.find((entry) => entry.milestoneId === "script.write-300"), undefined);

    // Attempts that never passed do not count either.
    const failed = measureMilestones([], new Date(T1), writingRun(300, 0));
    assert.equal(failed.find((entry) => entry.milestoneId === "script.write-300"), undefined);
  });

  it("says nothing about handwriting when the canvas has no history", () => {
    const records = measureMilestones([]);
    assert.equal(records.find((entry) => entry.milestoneId === "script.write-300"), undefined);
  });

  it("is deterministic for a given log", () => {
    const log = toneRun(40, 33);
    assert.deepEqual(measureMilestones(log, new Date(T1)), measureMilestones(log, new Date(T1)));
  });
});

describe("the loop closes", () => {
  const GOALS = ["lexicon.4000", "reading.news", "listening.news", "speaking.monologue"];

  function planFor(records: EvidenceRecord[], minutes = 45) {
    const standing = standingOf(records);
    return {
      standing,
      plan: composeAtlasPlan({
        passed: standing.passed,
        failed: standing.failed,
        goals: GOALS,
        minutesAvailable: minutes,
        dueCount: 0,
        now: new Date(T1),
      }),
    };
  }

  it("starts a fresh learner on tone perception", () => {
    const { plan } = planFor([]);
    const primary = plan.blocks.find((block) => block.slot === "primary");
    assert.equal(primary?.milestoneId, "sound.tones-isolated");
  });

  it("clears it and moves the plan on", () => {
    const before = planFor([]).plan;
    const after = planFor([record("sound.tones-isolated", "passed")]).plan;
    assert.notEqual(
      after.blocks.find((block) => block.slot === "primary")?.milestoneId,
      before.blocks.find((block) => block.slot === "primary")?.milestoneId,
    );
    assert.ok(
      after.frontier.some((entry) => entry.id === "sound.tones-talkers"),
      "the next sound milestone should be available once its prerequisite clears",
    );
  });

  it("turns a recorded failure into a repair, not a repeat", () => {
    const { standing, plan } = planFor([record("listening.slow", "failed")]);
    assert.deepEqual(standing.failed, ["listening.slow"]);
    const repair = plan.blocks.find((block) => block.kind === "repair");
    assert.ok(repair, "a failure must produce a repair block");
    assert.notEqual(repair!.milestoneId, "listening.slow");
    // The diagnosed cause is talker variability, which needs isolated tones, so
    // with nothing passed the repair starts one step earlier and says so.
    assert.equal(repair!.milestoneId, "sound.tones-isolated");
    assert.match(repair!.reason, /way back runs through/);
  });

  it("caps a pass so the milestone cannot be scheduled twice", () => {
    const { plan } = planFor([
      record("sound.tones-isolated", "passed"),
      record("sound.tones-talkers", "passed"),
    ]);
    const scheduled = plan.blocks.map((block) => block.milestoneId);
    assert.ok(!scheduled.includes("sound.tones-isolated"));
    assert.ok(!scheduled.includes("sound.tones-talkers"));
  });
});

describe("grammar evidence", () => {
  const at = "2026-11-28T12:00:00.000Z";

  function grammarItem(point: string, index: number, correct: boolean, mode: "cloze" | "order" | "translate" = "cloze", band = 1): PracticeAttempt {
    return {
      at,
      kind: "grammar",
      band,
      correct,
      point,
      exerciseId: `${point}-${index}`,
      mode,
    };
  }

  it("keeps the aspect point ids aligned with the content pack", async () => {
    const { getGrammarPoints } = await import("@/lib/content/load");
    const byId = new Map(getGrammarPoints().map((point) => [point.id, point]));
    assert.equal(ASPECT_POINT_IDS.size, 8);
    for (const id of ASPECT_POINT_IDS) {
      const point = byId.get(id);
      assert.ok(point, `${id} is no longer in the grammar pack`);
      assert.equal(point!.category, "动作的态", `${id} is no longer an aspect point`);
    }
  });

  it("measures aspect recognition only when the item count is real", () => {
    const few = Array.from({ length: 19 }, (_, index) => grammarItem("g062", index, true));
    assert.deepEqual(measureMilestones(few), []);

    const enough = Array.from({ length: 20 }, (_, index) => grammarItem("g062", index, true));
    const found = measureMilestones(enough).find((entry) => entry.milestoneId === "grammar.aspect");
    assert.ok(found);
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /Recognition, not free production/);
  });

  it("counts distinct items, not repeats", () => {
    // The same exercise answered twenty times is one item.
    const repeated = Array.from({ length: 40 }, () => ({
      ...grammarItem("g142", 0, true),
      exerciseId: "same-exercise",
      at: "2026-11-28T12:00:00.000Z",
    }));
    assert.deepEqual(measureMilestones(repeated), []);
  });

  it("lets a retry fix an earlier miss on the same item", () => {
    const log = [
      ...Array.from({ length: 19 }, (_, index) => grammarItem("g144", index, true)),
      grammarItem("g144", 99, false, "cloze"),
      { ...grammarItem("g144", 99, true, "cloze"), at: "2026-11-28T12:05:00.000Z" },
    ];
    const found = measureMilestones(log).find((entry) => entry.milestoneId === "grammar.aspect");
    assert.equal(found?.status, "passed");
    assert.match(found!.measurement, /20 of 20/);
  });

  it("fails aspect only when the choice is close to guessing", () => {
    const middling = Array.from({ length: 20 }, (_, index) => grammarItem("g062", index, index < 14));
    assert.deepEqual(measureMilestones(middling), []);

    const guessing = Array.from({ length: 20 }, (_, index) => grammarItem("g062", index, index < 8));
    const found = measureMilestones(guessing).find((entry) => entry.milestoneId === "grammar.aspect");
    assert.equal(found?.status, "failed");
  });

  it("ignores grammar points outside the aspect group", () => {
    const other = Array.from({ length: 40 }, (_, index) => grammarItem("g001", index, true));
    assert.deepEqual(measureMilestones(other), []);
  });

  it("measures word order from ordering items only, at band 1-2", () => {
    const cloze = Array.from({ length: 30 }, (_, index) => grammarItem("g001", index, true, "cloze"));
    assert.deepEqual(measureMilestones(cloze), [], "cloze does not isolate word order");

    const order = Array.from({ length: 20 }, (_, index) => grammarItem("g001", index, true, "order"));
    const found = measureMilestones(order).find((entry) => entry.milestoneId === "grammar.core");
    assert.equal(found?.status, "passed");
    assert.match(found!.measurement, /Arranging given pieces/);

    const highBand = Array.from({ length: 20 }, (_, index) => grammarItem("g200", index, true, "order", 5));
    assert.deepEqual(
      measureMilestones(highBand).filter((entry) => entry.milestoneId === "grammar.core"),
      [],
      "band 5 ordering is not evidence for the band 1-2 milestone",
    );
  });

  it("reports both grammar milestones at once when both qualify", () => {
    const log = [
      ...Array.from({ length: 20 }, (_, index) => grammarItem("g062", index, true, "cloze")),
      ...Array.from({ length: 20 }, (_, index) => grammarItem("g001", index, true, "order")),
    ];
    const ids = measureMilestones(log).map((entry) => entry.milestoneId).sort();
    assert.deepEqual(ids, ["grammar.aspect", "grammar.core"]);
  });
});

describe("character evidence", () => {
  const at = "2026-11-28T12:00:00.000Z";

  /**
   * Character ids in this test are synthetic: `measureMilestones` only needs
   * distinct `exerciseId`s, and inventing hanzi would obscure what is being
   * counted. The real drill uses the character itself as the id.
   */
  function scriptItem(point: string, exerciseId: string, correct: boolean, band = 1): PracticeAttempt {
    return { at, kind: "script", band, correct, point, exerciseId };
  }

  function readRun(total: number, correct: number): PracticeAttempt[] {
    return Array.from({ length: total }, (_, index) =>
      scriptItem("char.read", `char-${index}`, index < correct),
    );
  }

  function decomposeRun(total: number, correct: number): PracticeAttempt[] {
    return Array.from({ length: total }, (_, index) =>
      scriptItem("char.decompose", `part-${index}`, index < correct, 4),
    );
  }

  it("says nothing before a hundred distinct characters are tested", () => {
    const log = readRun(99, 99);
    assert.equal(
      measureMilestones(log).find((entry) => entry.milestoneId === "script.char-100"),
      undefined,
    );
  });

  it("passes the reading milestone at the stated bar, with its caveat", () => {
    const found = measureMilestones(readRun(100, 93)).find(
      (entry) => entry.milestoneId === "script.char-100",
    );
    assert.ok(found, "expected script.char-100 evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "character-drill");
    assert.match(found!.measurement, /93 of 100/);
    assert.match(found!.measurement, /not reading aloud/i);
  });

  it("counts a character once, at its latest answer", () => {
    const repeated = Array.from({ length: 150 }, () => scriptItem("char.read", "同一", true));
    assert.equal(
      measureMilestones(repeated).find((entry) => entry.milestoneId === "script.char-100"),
      undefined,
      "grinding one character is not a hundred characters",
    );
  });

  it("fails reading only when the characters are being met for the first time", () => {
    const nearMiss = readRun(100, 70);
    assert.equal(
      measureMilestones(nearMiss).find((entry) => entry.milestoneId === "script.char-100"),
      undefined,
      "a near miss is not a failure",
    );
    const bad = readRun(100, 40);
    assert.equal(
      measureMilestones(bad).find((entry) => entry.milestoneId === "script.char-100")?.status,
      "failed",
    );
  });

  it("measures decomposition from twenty characters, meaning part only", () => {
    const found = measureMilestones(decomposeRun(20, 19)).find(
      (entry) => entry.milestoneId === "script.char-600",
    );
    assert.ok(found);
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /19 of 20/);
    assert.match(found!.measurement, /chosen from options rather than produced/i);
  });

  it("does not let a strong sound score stand in for the meaning part", () => {
    const log = Array.from({ length: 20 }, (_, index) =>
      scriptItem("char.phonetic", `part-${index}`, true, 4),
    );
    assert.equal(
      measureMilestones(log).find((entry) => entry.milestoneId === "script.char-600"),
      undefined,
    );
  });

  it("keeps both character milestones off until they qualify", () => {
    assert.deepEqual(measureMilestones(readRun(20, 20)), []);
  });
});

/** Five slices of a level, `perSlice` answered from each, the first `right` of them correct. */
function vocabRun(level: number, perSlice: number, right: number): PracticeAttempt[] {
  const width = Math.floor(level / 5);
  const log: PracticeAttempt[] = [];
  let made = 0;
  for (let slice = 0; slice < 5; slice += 1) {
    for (let index = 0; index < perSlice; index += 1) {
      log.push({
        at: "2026-11-28T09:00:00.000Z",
        kind: "vocab",
        band: 1,
        correct: made < right,
        point: vocabPoint(level),
        exerciseId: `w${String(made).padStart(5, "0")}`,
        rank: slice * width + 1 + index,
      });
      made += 1;
    }
  }
  return log;
}

const lexiconIds = (log: PracticeAttempt[]) =>
  measureMilestones(log)
    .filter((entry) => entry.milestoneId.startsWith("lexicon."))
    .map((entry) => `${entry.milestoneId}:${entry.status}`);

describe("vocabulary size as milestone evidence", () => {
  it("passes lexicon.500 on the recognition half of its own bar", () => {
    const found = measureMilestones(vocabRun(500, 8, 38)).find(
      (entry) => entry.milestoneId === "lexicon.500",
    );
    assert.ok(found, "expected lexicon.500 evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "vocabulary-drill");
    assert.match(found!.measurement, /38 of 40/);
    assert.match(found!.measurement, /correcting for four-option guessing/);
    assert.match(found!.measurement, /unprompted was not tested/i);
  });

  it("will not pass a raw ninety percent once guessing is removed", () => {
    // 36 of 40 is 90% raw, which is 87% knowledge with four options.
    assert.deepEqual(lexiconIds(vocabRun(500, 8, 36)), []);
  });

  it("fails lexicon.500 when the first five hundred are mostly unmet", () => {
    assert.deepEqual(lexiconIds(vocabRun(500, 8, 24)), ["lexicon.500:failed"]);
  });

  it("says nothing about a level before forty words are in", () => {
    assert.deepEqual(lexiconIds(vocabRun(500, 7, 35)), []);
  });

  it("rules out a higher level without ever confirming one", () => {
    // Someone who knows none of the sampled words cannot be at 1,500, 4,000 or
    // 9,000 — but the test cannot confirm any of them, so only failures appear.
    const ids = lexiconIds(vocabRun(1500, 8, 0));
    assert.ok(ids.includes("lexicon.1500:failed"), ids.join(" "));
    assert.equal(ids.filter((id) => id.endsWith(":passed")).length, 0);
  });

  it("leaves a plausible higher level unjudged rather than passed", () => {
    // Every sampled word of the first 1,500 was recognised. That is not a
    // three-minute conversation, so there is nothing to record.
    assert.deepEqual(lexiconIds(vocabRun(1500, 8, 40)), []);
  });

  it("keeps the twenty-thousand-word milestone out of a 9,000-word run", () => {
    // The 9,000 test samples ranks 1-9,000 and files them under its own point;
    // the 20,000 estimate reads a different point and cannot borrow them.
    const ids = lexiconIds(vocabRun(9000, 8, 40));
    assert.equal(ids.filter((id) => id.startsWith("lexicon.20000")).length, 0);
  });

  it("rules out 20,000 when the sample cannot reach it, and never confirms it", () => {
    // A learner who gets most of the first slice of the 20,000-word test and
    // little of the rest cannot be at 20,000. The record has to say what the
    // milestone actually asks for — sourcing an essay's allusions — because
    // recognition never confirms it.
    const found = measureMilestones(vocabRun(20000, 8, 4)).find(
      (entry) => entry.milestoneId === "lexicon.20000",
    );
    assert.ok(found, "expected a 20,000 failure");
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /allusions/);
    assert.deepEqual(
      measureMilestones(vocabRun(20000, 8, 40)).filter((entry) =>
        entry.milestoneId.startsWith("lexicon."),
      ),
      [],
      "a perfect sample is not a confirmed 20,000 words",
    );
  });
});

/** Distinct speaking lines, `right` of them landed. */
function speakingRun(total: number, right: number): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at: "2026-11-28T09:00:00.000Z",
    kind: "speaking" as const,
    band: 1,
    correct: index < right,
    point: "intelligibility",
    exerciseId: `line-${index}`,
  }));
}

/** Distinct conversation prompts answered, `right` of them understood first time. */
function conversationRun(total: number, right: number, at = "2026-11-29T09:00:00.000Z"): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at,
    kind: "speaking" as const,
    band: 1,
    correct: index < right,
    point: SPEAKING_CONVERSATION_POINT,
    exerciseId: `hsk1-u00${index + 1}#0`,
  }));
}

describe("speaking evidence", () => {
  it("never passes the survival milestone from read-aloud practice", () => {
    const ids = measureMilestones(speakingRun(30, 30)).filter((entry) =>
      entry.milestoneId.startsWith("speaking."),
    );
    assert.deepEqual(
      ids.map((entry) => `${entry.milestoneId}:${entry.status}`),
      [],
      "reading lines aloud is not an eight-minute roleplay",
    );
  });

  it("rules survival out when half the lines cannot be transcribed", () => {
    const found = measureMilestones(speakingRun(12, 4)).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.ok(found, "expected speaking.survival evidence");
    assert.equal(found!.status, "failed");
    assert.equal(found!.source, "speaking-drill");
    assert.match(found!.measurement, /4 of 12 distinct lines/);
    assert.match(found!.measurement, /not spontaneous speech/i);
    assert.match(found!.measurement, /silent attempt counts as unintelligible/i);
  });

  it("leaves a borderline reader unjudged rather than failed", () => {
    assert.deepEqual(
      measureMilestones(speakingRun(12, 8)).filter((entry) =>
        entry.milestoneId.startsWith("speaking."),
      ),
      [],
    );
  });

  it("counts a line once, so re-reading one sentence is not twelve", () => {
    const repeated = Array.from({ length: 20 }, () => ({
      at: "2026-11-28T09:00:00.000Z",
      kind: "speaking" as const,
      band: 1,
      correct: false,
      point: "intelligibility",
      exerciseId: "same-line",
    }));
    assert.deepEqual(
      measureMilestones(repeated).filter((entry) => entry.milestoneId.startsWith("speaking.")),
      [],
    );
  });

  it("passes survival from eleven of twelve distinct conversation prompts", () => {
    const found = measureMilestones(conversationRun(12, 11)).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.ok(found, "expected speaking.survival evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "speaking-drill");
    assert.match(found!.measurement, /11 of 12 distinct prompts understood on the first attempt/);
    assert.match(found!.measurement, /not an eight-minute unscripted roleplay/);
    assert.match(found!.measurement, /tones, grammar and fluency are not graded/);
  });

  it("leaves ten of twelve unjudged rather than failed", () => {
    assert.deepEqual(
      measureMilestones(conversationRun(12, 10)).filter((entry) =>
        entry.milestoneId.startsWith("speaking."),
      ),
      [],
    );
  });

  it("fails survival when a conversation recogniser cannot resolve half the prompts", () => {
    const found = measureMilestones(conversationRun(12, 5)).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.ok(found, "expected speaking.survival evidence");
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /5 of 12 distinct conversation prompts/);
    assert.match(found!.measurement, /intelligibility, not a microphone artefact/);
  });

  it("waits for two loops before a conversation failure is a claim", () => {
    assert.deepEqual(
      measureMilestones(conversationRun(4, 1)).filter((entry) =>
        entry.milestoneId.startsWith("speaking."),
      ),
      [],
      "one bad loop is a bad day, not a milestone failure",
    );
    const found = measureMilestones(conversationRun(8, 3)).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.equal(found?.status, "failed");
    assert.match(found!.measurement, /3 of 8/);
  });

  it("lets a later conversation answer regress an earlier pass", () => {
    let log = conversationRun(12, 12);
    assert.equal(
      measureMilestones(log).find((entry) => entry.milestoneId === "speaking.survival")?.status,
      "passed",
    );

    log = [
      ...log,
      {
        at: "2026-11-30T09:00:00.000Z",
        kind: "speaking" as const,
        band: 1,
        correct: false,
        point: SPEAKING_CONVERSATION_POINT,
        exerciseId: "hsk1-u001#0",
      },
    ];
    assert.equal(
      measureMilestones(log).find((entry) => entry.milestoneId === "speaking.survival")?.status,
      "passed",
      "eleven of twelve still passes",
    );

    log = [
      ...log,
      {
        at: "2026-11-30T09:00:01.000Z",
        kind: "speaking" as const,
        band: 1,
        correct: false,
        point: SPEAKING_CONVERSATION_POINT,
        exerciseId: "hsk1-u002#0",
      },
    ];
    assert.deepEqual(
      measureMilestones(log).filter((entry) => entry.milestoneId === "speaking.survival"),
      [],
      "nine of twelve is neither a pass nor a failure",
    );

    for (const id of ["hsk1-u003#0", "hsk1-u004#0", "hsk1-u005#0", "hsk1-u006#0", "hsk1-u007#0"]) {
      log = [
        ...log,
        {
          at: "2026-11-30T09:00:02.000Z",
          kind: "speaking" as const,
          band: 1,
          correct: false,
          point: SPEAKING_CONVERSATION_POINT,
          exerciseId: id,
        },
      ];
    }
    const found = measureMilestones(log).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.equal(found?.status, "failed");
    assert.match(found!.measurement, /5 of 12/);
  });

  it("counts a conversation prompt once, so replaying one loop is not twelve", () => {
    const repeated: PracticeAttempt[] = Array.from({ length: 40 }, () => ({
      at: "2026-11-29T09:00:00.000Z",
      kind: "speaking" as const,
      band: 1,
      correct: true,
      point: SPEAKING_CONVERSATION_POINT,
      exerciseId: "hsk1-u001#0",
    }));
    assert.deepEqual(
      measureMilestones(repeated).filter((entry) => entry.milestoneId.startsWith("speaking.")),
      [],
    );
  });

  it("still lets the read-aloud drill fail survival when no conversation exists", () => {
    const found = measureMilestones(speakingRun(12, 4)).find(
      (entry) => entry.milestoneId === "speaking.survival",
    );
    assert.equal(found?.status, "failed");
    assert.match(found!.measurement, /read-aloud|read aloud/i);
    assert.match(found!.measurement, /passing needs the conversation loop/i);
  });
});

/** Distinct 把/被 transformation items, `right` of them grammatical. */
function beiRun(total: number, right: number): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at: "2026-11-28T09:00:00.000Z",
    kind: "grammar" as const,
    band: 4,
    correct: index < right,
    point: "bei.transform",
    exerciseId: `bei.${String(index + 1).padStart(2, "0")}`,
  }));
}

/**
 * One sitting on a passage: ten answers, one clock, one passage length.
 *
 * `clock` is the reading time recorded on every answer, which is what the
 * evidence rule reads; per-question timings never exist.
 */
function readingRun(options: {
  correct: number;
  elapsedMs?: number;
  characters?: number;
  passageId?: string;
  at?: string;
}): PracticeAttempt[] {
  const characters = options.characters ?? 312;
  const elapsedMs = options.elapsedMs ?? 150_000;
  const passageId = options.passageId ?? "rd-01";
  return Array.from({ length: 10 }, (_, index) => ({
    at: options.at ?? "2026-11-28T09:00:00.000Z",
    kind: "reading" as const,
    band: 3,
    correct: index < options.correct,
    point: "reading.sentences",
    exerciseId: passageId,
    passageChars: characters,
    elapsedMs,
  }));
}

const readingEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "reading.sentences");

function essayRun(id: string, correct: number): PracticeAttempt[] {
  return Array.from({ length: 10 }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "reading" as const,
    band: 4,
    correct: index < correct,
    point: "classical.recognise",
    exerciseId: `${id}.q.${index + 1}`,
  }));
}

const essayEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "grammar.formal");

describe("classical register evidence", () => {
  it("passes grammar.formal at nine of ten", () => {
    const found = essayEvidence(essayRun("gf-01", 9))[0];
    assert.ok(found, "expected grammar.formal evidence");
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /9 of 10 classical constructions/);
    assert.match(found!.measurement, /Writing classical prose was not tested/);
  });

  it("fails at six and leaves seven or eight unjudged", () => {
    assert.equal(essayEvidence(essayRun("gf-01", 6))[0]?.status, "failed");
    assert.deepEqual(essayEvidence(essayRun("gf-01", 7)), []);
    assert.deepEqual(essayEvidence(essayRun("gf-01", 8)), []);
  });

  it("does not take a report sitting as an essay sitting", () => {
    const report = essayRun("gf-01", 10).map((row) => ({ ...row, point: "report.comprehend" }));
    assert.deepEqual(essayEvidence(report), []);
  });
});

function idiomRun(correct: number, answered = 50): PracticeAttempt[] {
  return Array.from({ length: answered }, (_, index) => ({
    at: "2026-11-29T10:00:00.000Z",
    kind: "reading" as const,
    band: 2,
    correct: index < correct,
    point: "chengyu.recognise",
    exerciseId: `cy-${String(index + 1).padStart(2, "0")}.1`,
  }));
}

const idiomEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "culture.chengyu-50");

describe("chengyu bank evidence", () => {
  it("fails at twenty of fifty, which is what guessing gives", () => {
    const found = idiomEvidence(idiomRun(20))[0];
    assert.ok(found, "expected culture.chengyu-50 evidence");
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /20 of 50 four-character idioms/);
    assert.match(found!.measurement, /guessing four options would produce/);
    assert.match(found!.measurement, /was not tested and is not claimed/);
  });

  it("never passes, however many are placed", () => {
    // A perfect sitting is not evidence that the idioms can be used, so it writes
    // nothing at all: banking it as a pass would be the fabrication this rule exists
    // to avoid.
    assert.deepEqual(idiomEvidence(idiomRun(50)), []);
    assert.deepEqual(idiomEvidence(idiomRun(21)), []);
  });

  it("counts distinct items, not attempts", () => {
    // Ten items answered five times each: fifty rows, but ten items, and the rule
    // only judges a sitting of fifty. Counting rows would fail a learner who did not
    // sit the bank at all.
    const repeated = idiomRun(0, 10).flatMap((row) => [row, row, row, row, row]);
    assert.deepEqual(idiomEvidence(repeated), []);
  });

  it("keeps the first answer to an item, so a retry cannot lift a failure", () => {
    // Fifty items all wrong, then fifty right on a second pass: the first answers
    // are the sitting, and they are at chance.
    const first = idiomRun(0);
    const retry = first.map((row) => ({ ...row, correct: true }));
    assert.equal(idiomEvidence([...first, ...retry])[0]?.status, "failed");
  });
});

function fastRun(id: string, offsets: number[]): PracticeAttempt[] {
  const truth = [20, 20, 18, 19, 18, 18];
  return truth.map((syllables, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "listening" as const,
    band: 4,
    correct: Math.abs(offsets[index] ?? 0) <= Math.max(1, Math.round(syllables * 0.1)),
    point: "fast.segment",
    exerciseId: `${id}-${index + 1}`,
    syllables,
    syllablesCounted: syllables + (offsets[index] ?? 0),
  }));
}

const fastEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "sound.fast-speech");

describe("fast-speech evidence", () => {
  it("passes on a summed error within ten per cent", () => {
    // 113 syllables; 3 + 3 + 2 + 2 + 1 + 1 = 12 out, 11%.
    const found = fastEvidence(fastRun("fs-01", [0, 0, 0, 0, 0, 0]))[0];
    assert.ok(found, "expected sound.fast-speech evidence");
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /113 syllables in all/);
    assert.match(found!.measurement, /0 out, 0%/);
  });

  it("adds the six errors together rather than scoring segments", () => {
    // Two segments badly out, the rest exact: the sum is 24 of 113, 21% — not judged.
    assert.deepEqual(fastEvidence(fastRun("fs-01", [12, 12, 0, 0, 0, 0])), []);
  });

  it("fails at thirty per cent or worse", () => {
    assert.equal(fastEvidence(fastRun("fs-01", [20, 20, 0, 0, 0, 0]))[0]?.status, "failed");
  });

  it("needs all six segments before judging", () => {
    assert.deepEqual(fastEvidence(fastRun("fs-01", [0, 0, 0, 0, 0, 0]).slice(0, 5)), []);
  });

  it("ignores rows with no counts recorded", () => {
    const rows = fastRun("fs-01", [0, 0, 0, 0, 0, 0]).map((row) => {
      const { syllables: _t, syllablesCounted: _c, ...rest } = row;
      return rest;
    });
    assert.deepEqual(fastEvidence(rows), []);
  });
});

function reportRun(id: string, correct: number): PracticeAttempt[] {
  return Array.from({ length: 10 }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "reading" as const,
    band: 4,
    correct: index < correct,
    point: "report.comprehend",
    exerciseId: `${id}.q.${index + 1}`,
  }));
}

const reportEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "reading.news");

describe("news report evidence", () => {
  it("passes reading.news at nine of ten and says what it did not test", () => {
    const found = reportEvidence(reportRun("nr-01", 9))[0];
    assert.ok(found, "expected reading.news evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "reading-drill");
    assert.match(found!.measurement, /9 of 10 questions/);
    assert.match(found!.measurement, /summary cannot be graded/);
  });

  it("fails at six of ten and leaves seven or eight unjudged", () => {
    assert.equal(reportEvidence(reportRun("nr-01", 6))[0]?.status, "failed");
    assert.deepEqual(reportEvidence(reportRun("nr-01", 7)), []);
    assert.deepEqual(reportEvidence(reportRun("nr-01", 8)), []);
  });

  it("needs all ten answers before judging", () => {
    assert.deepEqual(reportEvidence(reportRun("nr-01", 10).slice(0, 9)), []);
  });

  it("does not read a prose page as a report", () => {
    const prose = reportRun("nr-01", 10).map((row) => ({ ...row, point: "prose.recognise" }));
    assert.deepEqual(reportEvidence(prose), []);
  });
});

function podcastRun(id: string, correct: number): PracticeAttempt[] {
  return Array.from({ length: 10 }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "listening" as const,
    band: 5,
    correct: index < correct,
    point: "podcast.follow",
    exerciseId: `${id}.q.${index + 1}`,
  }));
}

const podcastEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "listening.dialogue");

describe("conversation evidence", () => {
  it("passes listening.dialogue at eight of ten", () => {
    const found = podcastEvidence(podcastRun("pc-01", 8))[0];
    assert.ok(found, "expected listening.dialogue evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "listening-drill");
    assert.match(found!.measurement, /8 of 10 questions/);
    assert.match(found!.measurement, /synthesised voices/);
  });

  it("fails at five of ten and leaves six or seven unjudged", () => {
    assert.equal(podcastEvidence(podcastRun("pc-01", 5))[0]?.status, "failed");
    assert.deepEqual(podcastEvidence(podcastRun("pc-01", 6)), []);
    assert.deepEqual(podcastEvidence(podcastRun("pc-01", 7)), []);
  });

  it("needs all ten answers before judging", () => {
    assert.deepEqual(podcastEvidence(podcastRun("pc-01", 10).slice(0, 8)), []);
  });

  it("does not let a news bulletin count as a conversation", () => {
    const news = podcastRun("pc-01", 10).map((row) => ({ ...row, point: "news.listen" }));
    assert.deepEqual(podcastEvidence(news), []);
  });
});

function proseRun(id: string, charCorrect: number, wordCorrect: number): PracticeAttempt[] {
  const rows: PracticeAttempt[] = [];
  for (let index = 0; index < 34; index += 1) {
    rows.push({
      at: "2026-11-29T09:00:00.000Z",
      kind: "reading",
      band: 7,
      correct: index < charCorrect,
      point: "prose.recognise",
      exerciseId: `${id}.c.${index + 1}`,
    });
  }
  for (let index = 0; index < 8; index += 1) {
    rows.push({
      at: "2026-11-29T09:00:00.000Z",
      kind: "reading",
      band: 4,
      correct: index < wordCorrect,
      point: "prose.recognise",
      exerciseId: `${id}.w.${index + 1}`,
    });
  }
  return rows;
}

const proseEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "script.char-3500");

describe("literary page evidence", () => {
  it("passes char-3500 at thirty tail characters and seven words", () => {
    const found = proseEvidence(proseRun("pr-01", 30, 7))[0];
    assert.ok(found, "expected script.char-3500 evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "reading-drill");
    assert.match(found!.measurement, /30 of 34 tail characters/);
    assert.match(found!.measurement, /written for the drill/);
  });

  it("fails when the words are not understood, whatever the characters", () => {
    assert.equal(proseEvidence(proseRun("pr-01", 34, 3))[0]?.status, "failed");
  });

  it("fails at twenty-eight characters and leaves twenty-nine", () => {
    assert.equal(proseEvidence(proseRun("pr-01", 28, 8))[0]?.status, "failed");
    assert.deepEqual(proseEvidence(proseRun("pr-01", 29, 8)), []);
  });

  it("needs both question sets complete before judging", () => {
    const partial = proseRun("pr-01", 34, 8).slice(0, 40);
    assert.deepEqual(proseEvidence(partial), []);
  });

  it("judges each page separately rather than pooling them", () => {
    const found = proseEvidence([...proseRun("pr-01", 34, 8), ...proseRun("pr-02", 0, 0)]);
    assert.deepEqual(found.map((entry) => entry.status).sort(), ["failed", "passed"]);
  });

  it("keeps the first answer to each question", () => {
    const second = proseRun("pr-01", 34, 8).map((row) => ({
      ...row,
      at: "2026-11-29T10:00:00.000Z",
    }));
    const found = proseEvidence([...proseRun("pr-01", 10, 1), ...second])[0];
    assert.ok(found);
    assert.equal(found!.status, "failed");
  });
});

function bulletinRun(id: string, correct: number): PracticeAttempt[] {
  return Array.from({ length: 6 }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "listening" as const,
    band: 4,
    correct: index < correct,
    point: "news.listen",
    exerciseId: `${id}.q.${index + 1}`,
  }));
}

const bulletinEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "listening.news");

describe("news bulletin evidence", () => {
  it("passes listening.news at five of six", () => {
    const found = bulletinEvidence(bulletinRun("bc-01", 5))[0];
    assert.ok(found, "expected listening.news evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "listening-drill");
    assert.match(found!.measurement, /5 of 6 questions/);
    assert.match(found!.measurement, /synthesised voice/);
  });

  it("fails at two of six and leaves three or four unjudged", () => {
    assert.equal(bulletinEvidence(bulletinRun("bc-01", 2))[0]?.status, "failed");
    assert.deepEqual(bulletinEvidence(bulletinRun("bc-01", 3)), []);
    assert.deepEqual(bulletinEvidence(bulletinRun("bc-01", 4)), []);
  });

  it("needs all six questions before judging", () => {
    assert.deepEqual(bulletinEvidence(bulletinRun("bc-01", 1).slice(0, 4)), []);
  });

  it("keeps the first answer to each question", () => {
    const second = bulletinRun("bc-01", 6).map((row) => ({
      ...row,
      at: "2026-11-29T10:00:00.000Z",
    }));
    const found = bulletinEvidence([...bulletinRun("bc-01", 1), ...second])[0];
    assert.ok(found);
    assert.equal(found!.status, "failed");
  });

  it("judges each bulletin separately", () => {
    const found = bulletinEvidence([...bulletinRun("bc-01", 6), ...bulletinRun("bc-02", 1)]);
    assert.deepEqual(found.map((entry) => entry.status).sort(), ["failed", "passed"]);
  });
});

function sandhiRun(exact: number, total = 12): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "listening" as const,
    band: 3,
    correct: index < exact,
    point: "sandhi.transcribe",
    exerciseId: `cs-${String(index + 1).padStart(2, "0")}`,
  }));
}

const sandhiEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "sound.connected-speech");

describe("connected-speech evidence", () => {
  it("never passes above the bar, because sandhi is not tested", () => {
    assert.deepEqual(sandhiEvidence(sandhiRun(12)), []);
    assert.deepEqual(sandhiEvidence(sandhiRun(9)), []);
  });

  it("rules it out below half", () => {
    const found = sandhiEvidence(sandhiRun(4))[0];
    assert.ok(found, "expected sound.connected-speech evidence");
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /4 of 12 eight-syllable phrases/);
    assert.match(found!.measurement, /deliberately omits third-tone sandhi/);
  });

  it("needs the whole set before judging", () => {
    assert.deepEqual(sandhiEvidence(sandhiRun(2, 8)), []);
  });

  it("keeps the first answer per phrase", () => {
    const second = sandhiRun(12).map((row) => ({ ...row, at: "2026-11-29T10:00:00.000Z" }));
    const found = sandhiEvidence([...sandhiRun(3), ...second])[0];
    assert.ok(found);
    assert.equal(found!.status, "failed");
  });
});

function newsRun(item: string, chars: number, words: number): PracticeAttempt[] {
  const rows: PracticeAttempt[] = [];
  for (let index = 0; index < 20; index += 1) {
    rows.push({
      at: "2026-11-29T09:00:00.000Z",
      kind: "reading" as const,
      band: 5,
      correct: index < chars,
      point: "news.read",
      exerciseId: `${item}.c.${index + 1}`,
    });
  }
  for (let index = 0; index < 10; index += 1) {
    rows.push({
      at: "2026-11-29T09:00:00.000Z",
      kind: "reading" as const,
      band: 5,
      correct: index < words,
      point: "news.read",
      exerciseId: `${item}.w.${index + 1}`,
    });
  }
  return rows;
}

const newsEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "script.char-1800");

describe("unseen news evidence", () => {
  it("passes script.char-1800 at 19 of 20 characters and 8 of 10 compounds", () => {
    const found = newsEvidence(newsRun("nw-01", 19, 8))[0];
    assert.ok(found, "expected script.char-1800 evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "reading-drill");
    assert.match(found!.measurement, /19 of 20 characters/);
    assert.match(found!.measurement, /8 of 10/);
  });

  it("fails well below the bars", () => {
    const found = newsEvidence(newsRun("nw-01", 12, 4))[0];
    assert.ok(found);
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /not read rather than narrowly missed/);
  });

  it("leaves a near miss unjudged", () => {
    // 17 of 20 and 7 of 10: met neither bar, crossed neither failure threshold.
    assert.deepEqual(newsEvidence(newsRun("nw-01", 17, 7)), []);
  });

  it("does not judge a character-only sitting", () => {
    const half = newsRun("nw-01", 20, 0).filter((row) => row.exerciseId!.includes(".c."));
    assert.deepEqual(newsEvidence(half), []);
  });

  it("keeps the first answer to each question", () => {
    const second: PracticeAttempt[] = newsRun("nw-01", 20, 10).map((row) => ({
      ...row,
      at: "2026-11-29T10:00:00.000Z",
    }));
    // First sitting poor, second perfect: the second cannot overwrite it.
    const found = newsEvidence([...newsRun("nw-01", 12, 4), ...second])[0];
    assert.ok(found);
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /12 of 20/);
  });

  it("judges each item separately", () => {
    const found = newsEvidence([...newsRun("nw-01", 19, 8), ...newsRun("nw-02", 10, 3)]);
    assert.deepEqual(
      found.map((entry) => entry.status).sort(),
      ["failed", "passed"],
    );
  });
});

function complementRun(total: number, right: number): PracticeAttempt[] {
  return Array.from({ length: total }, (_, index) => ({
    at: "2026-11-29T09:00:00.000Z",
    kind: "grammar" as const,
    band: 4,
    correct: index < right,
    point: "complement.rewrite",
    exerciseId: `comp.${String(index + 1).padStart(2, "0")}`,
  }));
}

const complementEvidence = (log: PracticeAttempt[]) =>
  measureMilestones(log).filter((entry) => entry.milestoneId === "grammar.complements");

describe("complement evidence", () => {
  it("never passes grammar.complements on a four-way choice", () => {
    assert.deepEqual(
      complementEvidence(complementRun(15, 15)).map((entry) => entry.status),
      [],
      "choosing a rewrite is not producing one, and narration is not tested",
    );
  });

  it("rules it out when the choices are near chance", () => {
    const found = complementEvidence(complementRun(15, 6))[0];
    assert.ok(found, "expected grammar.complements evidence");
    assert.equal(found!.status, "failed");
    assert.equal(found!.source, "grammar-drill");
    assert.match(found!.measurement, /6 of 15 complement rewrites/);
    assert.match(found!.measurement, /never a pass/);
  });

  it("leaves a near-miss unjudged rather than failed", () => {
    assert.deepEqual(complementEvidence(complementRun(15, 10)), []);
  });

  it("needs the whole bank before judging", () => {
    // Six of nine wrong is not the milestone's fifteen sentences.
    assert.deepEqual(complementEvidence(complementRun(9, 2)), []);
  });

  it("does not confuse the complement point with the 把/被 point", () => {
    const log: PracticeAttempt[] = Array.from({ length: 15 }, (_, index) => ({
      at: "2026-11-29T09:00:00.000Z",
      kind: "grammar" as const,
      band: 4,
      correct: false,
      point: "bei.transform",
      exerciseId: `comp.${index}`,
    }));
    assert.deepEqual(complementEvidence(log), []);
  });
});

describe("timed reading evidence", () => {
  it("passes when the passage was read inside the clock and understood", () => {
    const found = readingEvidence(readingRun({ correct: 9, elapsedMs: 150_000 }))[0];
    assert.ok(found, "expected reading.sentences evidence");
    assert.equal(found!.status, "passed");
    assert.equal(found!.source, "reading-drill");
    assert.match(found!.measurement, /9 of 10 comprehension questions/);
    assert.match(found!.measurement, /312-character band-3 passage/);
    // 312 characters allow 250 seconds; the record has to state both numbers.
    assert.match(found!.measurement, /150s of the 250s/);
  });

  it("will not pass the same score outside the clock", () => {
    // Ninety percent comprehension is half the bar. The other half is speed,
    // and a slow read is a different claim rather than a smaller one.
    assert.deepEqual(
      readingEvidence(readingRun({ correct: 9, elapsedMs: 400_000 })),
      [],
      "a 6:40 read of 312 characters is not the milestone",
    );
  });

  it("rules it out when the questions were near chance", () => {
    const found = readingEvidence(readingRun({ correct: 2, elapsedMs: 90_000 }))[0];
    assert.ok(found, "expected a failure");
    assert.equal(found!.status, "failed");
    assert.match(found!.measurement, /2 of 10/);
    assert.match(found!.measurement, /inside that noise/);
  });

  it("refuses a score recorded faster than the text can be read", () => {
    // The passage stays on screen during the questions, so an instant clock plus
    // ten right is a reading done while answering. It is not a pass, and it is
    // not a failure either — it is not a sitting.
    assert.deepEqual(
      readingEvidence(readingRun({ correct: 10, elapsedMs: 900 })),
      [],
      "under a second for 312 characters is not reading",
    );
  });

  it("lets a real sitting follow a too-fast one on the same passage", () => {
    // The fast run cannot stand as evidence, and it must not take the passage's
    // slot either, or one misclick would retire the passage for good.
    const log = [
      ...readingRun({ correct: 10, elapsedMs: 800, at: "2026-11-28T09:00:00.000Z" }),
      ...readingRun({ correct: 9, elapsedMs: 150_000, at: "2026-11-28T09:20:00.000Z" }),
    ];
    const found = readingEvidence(log)[0];
    assert.ok(found, "expected the real sitting to count");
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /9 of 10/);
  });

  it("leaves a fast but shaky read unjudged", () => {
    // Five of ten is above the 20% fail floor and below the 90% pass bar: real
    // information, but not a verdict either way.
    assert.deepEqual(readingEvidence(readingRun({ correct: 5, elapsedMs: 90_000 })), []);
  });

  it("ignores a passage shorter than the milestone's 300 characters", () => {
    assert.deepEqual(
      readingEvidence(readingRun({ correct: 10, elapsedMs: 60_000, characters: 250 })),
      [],
      "a 250-character passage is a different, easier test",
    );
  });

  it("ignores a sitting with no clock", () => {
    const noClock = readingRun({ correct: 10 }).map((attempt) => {
      const { elapsedMs: _drop, ...rest } = attempt;
      return rest;
    });
    assert.deepEqual(readingEvidence(noClock), [], "a score with no clock is half a claim");
  });

  it("counts only the first sitting on a passage", () => {
    // The answers are shown after submitting, so a second run measures the
    // review screen. Ten right, then ten wrong, must not read as a pass.
    const log = [
      ...readingRun({ correct: 9, elapsedMs: 150_000, at: "2026-11-28T09:00:00.000Z" }),
      ...readingRun({ correct: 0, elapsedMs: 60_000, at: "2026-11-28T09:30:00.000Z" }),
    ];
    const found = readingEvidence(log)[0];
    assert.ok(found);
    assert.equal(found!.status, "passed");
    assert.match(found!.measurement, /9 of 10/);

    const reversed = [
      // Above the plausibility floor, so it really is the first sitting.
      ...readingRun({ correct: 0, elapsedMs: 90_000, at: "2026-11-28T09:00:00.000Z" }),
      ...readingRun({ correct: 9, elapsedMs: 150_000, at: "2026-11-28T09:30:00.000Z" }),
    ];
    const second = readingEvidence(reversed)[0];
    assert.ok(second);
    assert.equal(
      second!.status,
      "failed",
      "re-reading after seeing the answers cannot turn a fail into a pass",
    );
  });

  it("does not borrow another point's answers", () => {
    const log = readingRun({ correct: 10 }).map((attempt) => ({
      ...attempt,
      point: "reading.longform",
    }));
    assert.deepEqual(readingEvidence(log), []);
  });
});

describe("把/被 evidence", () => {
  it("never passes grammar.bei on a four-way choice", () => {
    const ids = measureMilestones(beiRun(15, 15)).filter(
      (entry) => entry.milestoneId === "grammar.bei",
    );
    assert.deepEqual(
      ids.map((entry) => entry.status),
      [],
      "choosing a rendering is not converting a sentence",
    );
  });

  it("rules it out when the choices are near chance", () => {
    const found = measureMilestones(beiRun(15, 5)).find(
      (entry) => entry.milestoneId === "grammar.bei",
    );
    assert.ok(found, "expected grammar.bei evidence");
    assert.equal(found!.status, "failed");
    assert.equal(found!.source, "grammar-drill");
    assert.match(found!.measurement, /5 of 15 把\/被 transformation items/);
    assert.match(found!.measurement, /shown rather than asked/);
  });

  it("leaves a near-miss unjudged rather than failed", () => {
    assert.deepEqual(
      measureMilestones(beiRun(15, 11)).filter((entry) => entry.milestoneId === "grammar.bei"),
      [],
    );
  });

  it("does not confuse the bei point with the aspect or core points", () => {
    const log: PracticeAttempt[] = Array.from({ length: 15 }, (_, index) => ({
      at: "2026-11-28T09:00:00.000Z",
      kind: "grammar" as const,
      band: 4,
      correct: false,
      point: "g142",
      exerciseId: `g142-${index}`,
    }));
    assert.deepEqual(
      measureMilestones(log).filter((entry) => entry.milestoneId === "grammar.bei"),
      [],
    );
  });
});
