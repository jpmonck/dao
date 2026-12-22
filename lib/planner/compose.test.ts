import assert from "node:assert/strict";
import test from "node:test";

import { composePlan, requiredMinutes, sortByPriority, type PlanInput } from "./compose";

const NOW = new Date("2026-11-27T09:00:00.000Z");

function base(overrides: Partial<PlanInput> = {}): PlanInput {
  return {
    now: NOW,
    band: 1,
    nextUnit: { id: "hsk1-u001", title: "First words 1", targetMinutes: 10, band: 1 },
    dueCount: 0,
    minutesAvailable: 20,
    // A learner who has already started. The first day is its own test below,
    // because it is the one day that does not open on new words.
    completedUnitCount: 1,
    sessionsToday: 0,
    ...overrides,
  };
}

test("the first day opens on tones, before any new word", () => {
  const plan = composePlan(base({ completedUnitCount: 0 }));
  assert.equal(plan.blocks[0]?.id, "first-sounds");
  // The lesson, not the test: a beginner cannot identify a tone before hearing one.
  assert.equal(plan.blocks[0]?.href, "/drills/tone/first?band=1");
  assert.equal(plan.blocks[1]?.kind, "lesson");
  // A tone block is the one required thing on day one; it is not optional.
  assert.equal(plan.blocks[0]?.required, true);
});

test("an empty backlog goes straight to the next lesson", () => {
  const plan = composePlan(base());
  assert.equal(plan.blocks[0]?.kind, "lesson");
  assert.equal(plan.blocks[0]?.href, "/hsk/unit/hsk1-u001");
  assert.equal(plan.warning, null);
});

test("due cards come before new material", () => {
  const plan = composePlan(base({ dueCount: 30, minutesAvailable: 30 }));
  assert.equal(plan.blocks[0]?.kind, "review");
  assert.equal(plan.blocks[0]?.required, true);
  assert.ok(plan.blocks.some((b) => b.kind === "lesson"));
});

test("review time is capped so a backlog cannot eat the whole session", () => {
  const plan = composePlan(base({ dueCount: 400, minutesAvailable: 30 }));
  const review = plan.blocks.find((b) => b.kind === "review");
  assert.ok(review, "review block should exist");
  assert.ok(review.minutes <= 30 * 0.55 + 1, `review took ${review.minutes} of 30 minutes`);
});

test("a large backlog produces an explicit warning rather than silent truncation", () => {
  const plan = composePlan(base({ dueCount: 400, minutesAvailable: 10 }));
  const review = plan.blocks.find((b) => b.kind === "review");
  assert.match(review?.reason ?? "", /wait their turn/);
  assert.ok(plan.warning === null || typeof plan.warning === "string");
});

test("a short budget truncates the lesson instead of dropping it", () => {
  const plan = composePlan(base({ minutesAvailable: 8, nextUnit: { id: "hsk3-u001", title: "X", targetMinutes: 20, band: 3 } }));
  const lesson = plan.blocks.find((b) => b.kind === "lesson");
  assert.ok(lesson, "lesson should survive a small budget");
  assert.match(lesson.reason, /partial session/);
});

test("a weak tone adds a targeted drill", () => {
  const plan = composePlan(base({ minutesAvailable: 30, weakTones: [3, 4] }));
  const drill = plan.blocks.find((b) => b.kind === "drill");
  assert.ok(drill);
  assert.match(drill.title, /third tone/);
});

test("speaking is in the day even when it is short", () => {
  // The defect this guards: speaking was last and needed eight spare minutes,
  // so a 12- or 25-minute day never contained any production at all.
  const tight = composePlan(base({ minutesAvailable: 12 }));
  const roomy = composePlan(base({ minutesAvailable: 45 }));
  assert.equal(tight.blocks.some((b) => b.kind === "tutor"), true);
  assert.equal(roomy.blocks.some((b) => b.kind === "tutor"), true);
  // And it is production, not a page view: the link is the loop that records
  // spoken lines, not the tutor roster.
  const tutor = tight.blocks.find((b) => b.kind === "tutor");
  assert.match(tutor?.href ?? "", /^\/speaking\?band=/);
  // Review still comes first when there is a backlog.
  const loaded = composePlan(base({ minutesAvailable: 25, dueCount: 30 }));
  assert.equal(loaded.blocks[0]?.kind, "review");
});

test("total never wildly exceeds the budget the learner stated", () => {
  for (const minutes of [5, 10, 15, 20, 30, 45, 60, 120]) {
    const plan = composePlan(base({ minutesAvailable: minutes, dueCount: 50, weakTones: [2] }));
    assert.ok(
      plan.totalMinutes <= minutes + 10,
      `budget ${minutes} produced ${plan.totalMinutes}`,
    );
  }
});

test("the budget is clamped to a sane range", () => {
  assert.equal(composePlan(base({ minutesAvailable: 0 })).budgetMinutes, 5);
  assert.equal(composePlan(base({ minutesAvailable: 9999 })).budgetMinutes, 120);
});

test("no next unit still yields a useful plan", () => {
  const plan = composePlan(base({ nextUnit: null, dueCount: 12, minutesAvailable: 20 }));
  assert.equal(plan.blocks[0]?.kind, "review");
  assert.ok(plan.totalMinutes > 0);
});

test("an entirely empty state is honest instead of inventing work", () => {
  // A brand-new learner with no course and no backlog: nothing is due, nothing
  // can be taught, and the day says so instead of padding itself.
  const plan = composePlan(
    base({ nextUnit: null, dueCount: 0, minutesAvailable: 20, completedUnitCount: 0 }),
  );
  assert.equal(plan.blocks.length, 0);
  assert.match(plan.summary, /Nothing to do today/);
});

test("requiredMinutes counts only the blocks that cost retention", () => {
  const plan = composePlan(base({ dueCount: 40, minutesAvailable: 30 }));
  const required = requiredMinutes(plan);
  assert.ok(required > 0);
  assert.ok(required <= plan.totalMinutes);
});

test("sortByPriority is stable in priority order and does not mutate input", () => {
  const plan = composePlan(base({ dueCount: 20, minutesAvailable: 45, weakTones: [4] }));
  const copy = plan.blocks.map((b) => b.id);
  const sorted = sortByPriority(plan.blocks);
  assert.deepEqual(plan.blocks.map((b) => b.id), copy);
  assert.equal(sorted[0]?.kind, "review");
});

test("the plan is deterministic for identical input", () => {
  const input = base({ dueCount: 17, minutesAvailable: 33, weakTones: [1] });
  assert.deepEqual(composePlan(input), composePlan(input));
});

test("reading is added once the learner has finished a unit, and never before", () => {
  const fresh = composePlan(base({ minutesAvailable: 60, completedUnitCount: 0 }));
  assert.equal(fresh.blocks.some((b) => b.kind === "reading"), false);

  const reader = composePlan(base({ minutesAvailable: 60, completedUnitCount: 4 }));
  const reading = reader.blocks.find((b) => b.kind === "reading");
  assert.ok(reading, "a learner with four units done should get reading");
  assert.match(reading.href ?? "", /^\/read\?band=/);
  assert.match(reading.reason, /95%/);
});

test("dictation is added as a short output block with a working link", () => {
  const plan = composePlan(base({ minutesAvailable: 60, completedUnitCount: 2 }));
  const dictation = plan.blocks.find((b) => b.kind === "dictation");
  assert.ok(dictation, "expected a dictation block");
  assert.match(dictation.href ?? "", /^\/drills\/dictation\?band=/);
  assert.ok(dictation.minutes <= 6, `dictation took ${dictation.minutes} minutes`);
  assert.match(dictation.reason, /listening problem apart from a spelling problem/);
});

test("speaking comes before reading and dictation", () => {
  // Speaking uses the words just met, and when it was scheduled last it never
  // happened on a default day: reading and dictation took the slack first.
  const plan = composePlan(base({ minutesAvailable: 120, completedUnitCount: 5 }));
  const order = plan.blocks.map((b) => b.kind).filter((kind) =>
    ["reading", "dictation", "tutor"].includes(kind),
  );
  assert.deepEqual(order, ["tutor", "reading", "dictation"]);
});

test("a tight budget spends itself on the lesson rather than adding four skills", () => {
  const plan = composePlan(base({ minutesAvailable: 12, completedUnitCount: 5 }));
  assert.ok(plan.totalMinutes <= 12 + 10);
  assert.equal(plan.blocks.some((b) => b.kind === "reading" && b.minutes < 3), false);
});

test("an ordered unit list keeps the first lesson scheduled and carries the rest", () => {
  const plan = composePlan(
    base({
      minutesAvailable: 45,
      nextUnits: [
        { id: "hsk1-u001", title: "First words 1", targetMinutes: 10, band: 1 },
        { id: "hsk1-u002", title: "First words 2", targetMinutes: 10, band: 1 },
        { id: "hsk1-u003", title: "First words 3", targetMinutes: 10, band: 1 },
      ],
    }),
  );
  assert.equal(plan.blocks.find((block) => block.kind === "lesson")?.href, "/hsk/unit/hsk1-u001");
  assert.deepEqual(
    plan.extraLessons.map((lesson) => lesson.id),
    ["hsk1-u002", "hsk1-u003"],
  );
  // The plan itself is still one lesson; extra units are candidates for slack,
  // not blocks that could displace reading, dictation or the tutor.
  assert.equal(plan.blocks.filter((block) => block.kind === "lesson").length, 1);
});

test("the single-unit shape still returns no extra lessons", () => {
  const plan = composePlan(base({ minutesAvailable: 45 }));
  assert.deepEqual(plan.extraLessons, []);
});

test("every block has a reason and a non-zero duration", () => {
  const plan = composePlan(base({ dueCount: 25, minutesAvailable: 60, weakTones: [3] }));
  for (const block of plan.blocks) {
    assert.ok(block.reason.length > 10, `block ${block.id} has no useful reason`);
    assert.ok(block.minutes > 0, `block ${block.id} has zero minutes`);
  }
});

test("a repeated speaking miss retargets the speaking block at the failing unit", () => {
  const plain = composePlan(base());
  const tutor = plain.blocks.find((block) => block.id === "tutor");
  assert.ok(tutor);
  assert.equal(tutor.href, "/speaking?band=1&unit=hsk1-u001", "the next unit by default");

  const retargeted = composePlan(
    base({
      speakingFlaws: [{ hanzi: "我", sessions: 3, tones: [3], unitId: "hsk1-u004" }],
    }),
  );
  const repair = retargeted.blocks.find((block) => block.id === "tutor");
  assert.ok(repair);
  // The same slot, aimed somewhere else: the measurement changes tomorrow's plan
  // without adding minutes or dropping the day's new vocabulary.
  assert.equal(repair.href, "/speaking?band=1&unit=hsk1-u004");
  assert.match(repair.title, /repair 我/);
  assert.match(repair.reason, /3 separate loops/);
  assert.equal(
    retargeted.blocks.length,
    plain.blocks.length,
    "repairing speech must not crowd out another block",
  );
});

test("one miss is a bad day, not a plan change", () => {
  const plan = composePlan(
    base({ speakingFlaws: [{ hanzi: "我", sessions: 1, tones: [3], unitId: "hsk1-u004" }] }),
  );
  const tutor = plan.blocks.find((block) => block.id === "tutor");
  assert.equal(tutor?.href, "/speaking?band=1&unit=hsk1-u001");
});

test("the worst repeated miss wins, and the plan stays deterministic", () => {
  const flaws = [
    { hanzi: "是", sessions: 4, tones: [4], unitId: "hsk1-u002" },
    { hanzi: "我", sessions: 2, tones: [3], unitId: "hsk1-u004" },
  ];
  const first = composePlan(base({ speakingFlaws: flaws }));
  const second = composePlan(base({ speakingFlaws: [...flaws] }));
  assert.deepEqual(first, second);
  assert.match(first.blocks.find((block) => block.id === "tutor")!.title, /是/);
});
