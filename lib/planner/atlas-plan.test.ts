import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MILESTONES } from "@/lib/atlas/milestones";
import { prerequisitesOf } from "@/lib/atlas/graph";
import {
  ACTIVITIES,
  activityFor,
  composeAtlasPlan,
  frontierOf,
  nextMilestone,
  unlockCount,
} from "./atlas-plan";

const NOW = new Date("2026-11-28T09:00:00.000Z");
const HSK6 = [
  "lexicon.4000",
  "reading.news",
  "listening.news",
  "writing.message",
  "speaking.monologue",
  "grammar.complements",
];

function plan(overrides: Partial<Parameters<typeof composeAtlasPlan>[0]> = {}) {
  return composeAtlasPlan({
    passed: new Set<string>(),
    goals: HSK6,
    minutesAvailable: 25,
    dueCount: 0,
    now: NOW,
    ...overrides,
  });
}

describe("frontier", () => {
  it("starts only at milestones with no prerequisites", () => {
    const ordered = new Set(MILESTONES.map((milestone) => milestone.id));
    const frontier = frontierOf(MILESTONES, ordered, new Set());
    assert.deepEqual(
      frontier.map((milestone) => milestone.id).sort(),
      ["script.char-100", "sound.tones-isolated"],
    );
  });

  it("opens up as prerequisites clear", () => {
    const ordered = new Set(MILESTONES.map((milestone) => milestone.id));
    const frontier = frontierOf(MILESTONES, ordered, new Set(["sound.tones-isolated"]));
    const ids = frontier.map((milestone) => milestone.id);
    assert.ok(ids.includes("speaking.survival"), "survival speaking should unlock");
    assert.ok(ids.includes("sound.tones-talkers"), "the next sound milestone should unlock");
    assert.ok(!ids.includes("listening.slow"), "listening needs the talker milestone too");
  });

  it("counts downstream work for prioritisation", () => {
    const ordered = new Set(MILESTONES.map((milestone) => milestone.id));
    const tone = unlockCount(MILESTONES, "sound.tones-isolated", ordered);
    const char = unlockCount(MILESTONES, "script.char-100", ordered);
    // Both are entry points that everything depends on; both should be large.
    assert.ok(tone > 5, `tone perception unlocks ${tone} milestones`);
    assert.ok(char > 5, `basic characters unlock ${char} milestones`);
  });

  it("returns zero for a milestone nothing depends on", () => {
    const ordered = new Set(MILESTONES.map((milestone) => milestone.id));
    assert.equal(unlockCount(MILESTONES, "writing.literary", ordered), 0);
  });
});

describe("composing a day", () => {
  it("schedules nothing whose prerequisites are unmet", () => {
    // Walk through the plan repeatedly, clearing what it says, and check every
    // scheduled milestone against the evidence available at that moment.
    let passed = new Set<string>();
    for (let day = 0; day < 40; day += 1) {
      const today = plan({ passed, minutesAvailable: 60, dueCount: 0 });
      for (const block of today.blocks) {
        if (!block.milestoneId) continue;
        const required = prerequisitesOf(MILESTONES, block.milestoneId)
          .filter((id) => id !== block.milestoneId);
        for (const id of required) {
          assert.ok(
            passed.has(id) || today.blocks.some((b) => b.milestoneId === id),
            `${block.milestoneId} scheduled before ${id} on day ${day}`,
          );
        }
      }
      const cleared = today.blocks
        .map((block) => block.milestoneId)
        .filter((id): id is string => Boolean(id));
      if (cleared.length === 0) break;
      passed = new Set([...passed, ...cleared]);
    }
    assert.ok(passed.size > 10, `only cleared ${passed.size} milestones across 40 days`);
  });

  it("puts retrieval first", () => {
    const today = plan({ dueCount: 40, minutesAvailable: 30 });
    assert.equal(today.blocks[0]?.kind, "review");
    assert.equal(today.blocks[0]?.slot, "review");
  });

  it("caps retrieval so it cannot eat the day", () => {
    const today = plan({ dueCount: 5000, minutesAvailable: 30 });
    const review = today.blocks.find((block) => block.kind === "review")!;
    assert.ok(review.minutes <= 30 * 0.4 + 1, `review took ${review.minutes} of 30`);
    // And still says so rather than silently dropping cards.
    assert.match(review.reason, /wait their turn/);
  });

  it("teaches perception before anything else", () => {
    // The atlas claims "perception first"; the planner has to mean it.
    const today = plan({ minutesAvailable: 45 });
    const primary = today.blocks.find((block) => block.slot === "primary")!;
    assert.equal(primary.domain, "sound", "a fresh learner starts with hearing, not characters");
  });

  it("stops preferring sound once it has been started", () => {
    const today = plan({
      passed: new Set(["sound.tones-isolated"]),
      minutesAvailable: 45,
    });
    const primary = today.blocks.find((block) => block.slot === "primary")!;
    assert.notEqual(primary.domain, "sound", "the perception floor is a floor, not a bias");
  });

  it("advances a milestone and explains what will clear it", () => {
    const today = plan({ minutesAvailable: 45 });
    const primary = today.blocks.find((block) => block.slot === "primary");
    assert.ok(primary, "a day with goals must advance something");
    assert.ok(primary.evidence && primary.evidence.length > 20, "a milestone needs stated evidence");
    assert.ok(primary.milestoneId);
    assert.equal(today.focus, primary.milestoneId);
  });

  it("links every block somewhere real", () => {
    const today = plan({ dueCount: 12, minutesAvailable: 60 });
    for (const block of today.blocks) {
      assert.ok(block.href?.startsWith("/"), `${block.id} has no href`);
    }
  });

  it("touches a second domain when there is time", () => {
    const today = plan({ minutesAvailable: 90 });
    const slots = today.blocks.map((block) => block.slot);
    assert.ok(slots.includes("breadth"), "a long day should not be single-domain");
    const domains = new Set(today.blocks.map((block) => block.domain).filter(Boolean));
    assert.ok(domains.size >= 2);
  });

  it("caps any single milestone at one sitting", () => {
    // A 120-minute day must not become two hours of one tone drill: massed
    // practice at the same total minutes is learned worse than spread practice.
    for (const minutes of [45, 60, 90, 120]) {
      const today = plan({ minutesAvailable: minutes });
      for (const block of today.blocks) {
        assert.ok(
          block.minutes <= 35,
          `${minutes} min budget produced a ${block.minutes} min ${block.slot} block`,
        );
      }
    }
  });

  it("spreads a long day across three domains", () => {
    const today = plan({ minutesAvailable: 120 });
    const domains = new Set(today.blocks.map((block) => block.domain).filter(Boolean));
    assert.ok(domains.size >= 3, `only touched ${domains.size} domains in 120 minutes`);
  });

  it("does not overrun the budget", () => {
    for (const minutes of [5, 10, 15, 25, 45, 60, 90, 120]) {
      const today = plan({ minutesAvailable: minutes, dueCount: 25 });
      assert.ok(
        today.totalMinutes <= today.budgetMinutes,
        `${minutes} min budget produced ${today.totalMinutes}`,
      );
    }
  });

  it("produces no useless tiny blocks", () => {
    for (const minutes of [5, 8, 12, 20]) {
      const today = plan({ minutesAvailable: minutes });
      for (const block of today.blocks) {
        assert.ok(block.minutes >= 3, `${block.id} is ${block.minutes} minutes`);
      }
    }
  });

  it("warns instead of shrinking silently on a short day", () => {
    const today = plan({ minutesAvailable: 8, dueCount: 2 });
    assert.ok(today.warning, "a tiny budget needs a warning");
  });

  it("keeps scheduled milestones out of the frontier", () => {
    const today = plan({ minutesAvailable: 90 });
    const scheduled = new Set(
      today.blocks.map((block) => block.milestoneId).filter((id): id is string => Boolean(id)),
    );
    for (const entry of today.frontier) {
      assert.ok(!scheduled.has(entry.id), `${entry.id} is both scheduled and queued`);
    }
  });

  it("stops cleanly when every goal is cleared", () => {
    const all = new Set(MILESTONES.map((milestone) => milestone.id));
    const today = plan({ passed: all });
    assert.deepEqual(today.blocks, []);
    assert.match(today.summary, /Nothing outstanding/);
  });

  it("throws on an empty goal set rather than guessing", () => {
    assert.throws(() => plan({ goals: [] }));
  });
});

describe("repair", () => {
  it("never repeats the milestone that failed", () => {
    for (const failed of ["listening.news", "speaking.transactional", "reading.longform"]) {
      const today = plan({ failed: [failed], minutesAvailable: 60 });
      const repair = today.blocks.find((block) => block.kind === "repair");
      assert.ok(repair, `${failed} must produce a repair block`);
      assert.notEqual(repair!.milestoneId, failed);
      assert.match(repair!.reason, /will not fix it/);
    }
  });

  it("repairs at the cause when the cause is reachable", () => {
    // With the prerequisite in evidence, the diagnosed cause is schedulable
    // itself rather than one step before it.
    const today = plan({
      failed: ["listening.news"],
      passed: new Set(["sound.tones-isolated", "sound.tones-talkers"]),
      minutesAvailable: 60,
    });
    const repair = today.blocks.find((block) => block.kind === "repair");
    assert.equal(repair?.milestoneId, "sound.connected-speech");
  });

  it("walks to the deepest reachable step when the cause is several away", () => {
    const today = plan({ failed: ["listening.news"], minutesAvailable: 60 });
    const repair = today.blocks.find((block) => block.kind === "repair");
    // Nothing is passed, so the way back starts at the first sound milestone.
    assert.equal(repair?.milestoneId, "sound.tones-isolated");
    assert.match(repair!.reason, /way back runs through/);
  });

  it("names only the steps that are actually on the way back", () => {
    const today = plan({ failed: ["listening.news"], minutesAvailable: 60 });
    const repair = today.blocks.find((block) => block.kind === "repair")!;
    // The whole graph has dozens of ancestors; the sentence should name the
    // handful that lie between here and the cause.
    const named = (repair.reason.match(/"/g) ?? []).length / 2;
    assert.ok(named <= 4, `the explanation names ${named} milestones`);
  });

  it("never schedules anything before its prerequisites, even on a repair day", () => {
    for (const failed of ["listening.news", "speaking.transactional", "reading.classical"]) {
      const today = plan({ failed: [failed], minutesAvailable: 90 });
      const seen = new Set<string>();
      for (const block of today.blocks) {
        if (!block.milestoneId) continue;
        const milestone = MILESTONES.find((entry) => entry.id === block.milestoneId)!;
        for (const required of milestone.requires) {
          assert.ok(
            seen.has(required),
            `${failed}: ${milestone.id} scheduled before ${required}`,
          );
        }
        seen.add(block.milestoneId);
      }
    }
  });

  it("puts the repair before new material", () => {
    const today = plan({ failed: ["listening.news"], minutesAvailable: 60, dueCount: 10 });
    const repairIndex = today.blocks.findIndex((block) => block.kind === "repair");
    const primaryIndex = today.blocks.findIndex((block) => block.slot === "primary");
    if (primaryIndex >= 0) assert.ok(repairIndex < primaryIndex);
  });

  it("falls back to a second cause when the first is cleared", () => {
    // listening.news has two remediation edges; clearing one should not disable
    // the other, because either can be the real cause.
    const today = plan({
      failed: ["listening.news"],
      passed: new Set(["sound.connected-speech"]),
      minutesAvailable: 60,
    });
    const repair = today.blocks.find((block) => block.kind === "repair");
    assert.ok(repair, "a second cause should still produce a repair");
    // The lexical cause is diagnosed now, and its own prerequisite is where the
    // repair actually starts.
    assert.match(repair!.reason, /fixed register/i);
    assert.ok(
      ["lexicon.500", "script.char-100", "lexicon.1500"].includes(repair!.milestoneId!),
      `unexpected repair target ${repair!.milestoneId}`,
    );
  });

  it("says the day is a repair day", () => {
    const today = plan({ failed: ["speaking.transactional"], minutesAvailable: 60 });
    assert.match(today.warning ?? "", /repair day/i);
  });

  it("does not send someone to repair what they already cleared", () => {
    const today = plan({
      failed: ["listening.news"],
      passed: new Set(["sound.connected-speech", "lexicon.1500"]),
      minutesAvailable: 60,
    });
    const repair = today.blocks.find((block) => block.kind === "repair");
    assert.equal(repair, undefined, "every cause is already cleared");
    assert.match(today.warning ?? "", /stale/i);
  });

  it("ignores failures it has never heard of", () => {
    const today = plan({ failed: ["not.a.milestone"], minutesAvailable: 45 });
    assert.equal(today.blocks.filter((block) => block.kind === "repair").length, 0);
  });
});

describe("activities", () => {
  it("exists for every domain", () => {
    const domains = new Set(MILESTONES.map((milestone) => milestone.domain));
    for (const domain of domains) {
      assert.ok(ACTIVITIES[domain], `no activity for ${domain}`);
      assert.ok(ACTIVITIES[domain].href.startsWith("/"));
      assert.ok(ACTIVITIES[domain].doing.length > 20);
    }
  });

  it("sends the handwriting milestone to the writing canvas", () => {
    const write = MILESTONES.find((entry) => entry.id === "script.write-300");
    assert.ok(write);
    const activity = activityFor(write!);
    assert.equal(activity.href, "/write");
    assert.equal(activity.approximate, false);
    assert.match(activity.doing, /shape/i);

    // The rest of the script domain still goes to character recognition.
    const read = MILESTONES.find((entry) => entry.id === "script.char-600");
    assert.ok(read);
    assert.equal(activityFor(read!).href, "/drills/characters");
  });

  it("admits which domains have no purpose-built screen", () => {
    const approximate = Object.entries(ACTIVITIES)
      .filter(([, activity]) => activity.approximate)
      .map(([domain]) => domain);
    // Writing and culture are the known gaps. If this list grows, the product
    // is drifting behind the model and the test should say so.
    assert.deepEqual(approximate.sort(), ["culture", "writing"]);
  });
});

describe("nextMilestone", () => {
  it("returns the highest-leverage entry point for a fresh learner", () => {
    const next = nextMilestone(new Set(), HSK6);
    assert.ok(next);
    assert.deepEqual(next!.requires, [], "the first thing must be an entry point");
  });

  it("returns null when done", () => {
    const all = new Set(MILESTONES.map((milestone) => milestone.id));
    assert.equal(nextMilestone(all, HSK6), null);
  });
});
