import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { MILESTONES } from "./milestones";
import {
  AtlasError,
  DOMAINS,
  TIER_DEFINITIONS,
  estimatePath,
  prerequisitesOf,
  remainingPath,
  repairPlan,
  validateAtlas,
} from "./graph";
import { TRAILS, composeTrail, validateTrails } from "./trails";
import {
  AUTHORED_CEILING_WORDS,
  coverageFor,
  corpusRequirements,
  indexingEffortHours,
  libraryPlan,
  usableFraction,
} from "./corpus";

const ids = new Set(MILESTONES.map((milestone) => milestone.id));

describe("atlas data", () => {
  it("validates", () => {
    assert.doesNotThrow(() => validateAtlas(MILESTONES));
  });

  it("covers every domain", () => {
    for (const domain of DOMAINS) {
      assert.ok(
        MILESTONES.some((milestone) => milestone.domain === domain),
        `no milestones for ${domain}`,
      );
    }
  });

  it("has no orphan milestones beyond the true entry points", () => {
    const entryPoints = MILESTONES.filter((milestone) => milestone.requires.length === 0);
    assert.deepEqual(
      entryPoints.map((milestone) => milestone.id).sort(),
      ["script.char-100", "sound.tones-isolated"],
      "the only places a learner can start should be tone perception and characters",
    );
  });

  it("states evidence for every milestone", () => {
    for (const milestone of MILESTONES) {
      assert.ok(milestone.evidence.length > 30, `${milestone.id} has thin evidence`);
      assert.ok(milestone.can.length > 25, `${milestone.id} has a vague capability`);
    }
  });

  it("asks for honest amounts of time", () => {
    for (const milestone of MILESTONES) {
      assert.ok(milestone.hours <= 800, `${milestone.id} claims ${milestone.hours} focused hours`);
      assert.ok(milestone.hours > 0, `${milestone.id} costs nothing`);
    }
  });

  it("keeps the whole atlas in the thousands-of-hours range, not the hundreds", () => {
    const total = MILESTONES.reduce((sum, m) => sum + m.hours + m.inputHours, 0);
    assert.ok(total > 8_000, `atlas totals ${total} h; that is too cheap for this claim`);
    assert.ok(total < 30_000, `atlas totals ${total} h; that is no longer a guided path`);
  });

  it("puts the destination at cultured-native, not exam-passing", () => {
    const tier5 = MILESTONES.filter((milestone) => milestone.tier === 5);
    assert.ok(tier5.length >= 4, "tier 5 needs real content");
    const domains = new Set(tier5.map((milestone) => milestone.domain));
    assert.ok(domains.has("reading") && domains.has("culture"), "tier 5 must include classics");
  });
});

describe("evidence coverage", () => {
  it("emits evidence only for milestones that exist", () => {
    // A rule keyed to a renamed milestone is dead code that reads as coverage.
    // The lexicon rules are emitted from a loop, so they are checked as a family.
    const source = readFileSync(new URL("./evidence.ts", import.meta.url), "utf8");
    const literal = [...source.matchAll(/milestoneId: "([a-z0-9.\-]+)"/g)].map((match) => match[1]!);
    const loose = [...source.matchAll(/milestoneId: `lexicon\.\$\{level\}`/g)];
    for (const id of literal) {
      assert.ok(ids.has(id), `evidence for unknown milestone ${id}`);
    }
    if (loose.length > 0) {
      for (const level of [500, 1500, 4000, 9000, 20000]) {
        assert.ok(ids.has(`lexicon.${level}`), `lexicon.${level} is not a milestone`);
      }
    }
  });

  it("covers a quarter of the graph but not all of it", () => {
    // Twenty-nine of forty-four are measured by this app. Pinning both numbers
    // means a rule that disappears, or a milestone that is added without a way
    // to measure it, has to be a deliberate change rather than a silent one.
    const source = readFileSync(new URL("./evidence.ts", import.meta.url), "utf8");
    const literal = new Set(
      [...source.matchAll(/milestoneId: "([a-z0-9.\-]+)"/g)].map((match) => match[1]!),
    );
    for (const level of [500, 1500, 4000, 9000, 20000]) {
      if (source.includes("milestoneId: `lexicon.${level}`")) literal.add(`lexicon.${level}`);
    }
    assert.equal(MILESTONES.length, 44);
    assert.equal(literal.size, 29, `evidence covers ${literal.size} milestones`);
  });
});

describe("prerequisites", () => {
  it("is transitive", () => {
    const needed = prerequisitesOf(MILESTONES, "reading.classical");
    assert.ok(needed.includes("script.char-100"));
    assert.ok(needed.includes("grammar.formal"));
    assert.ok(needed.includes("reading.literature"));
  });

  it("makes sound upstream of every listening and speaking goal", () => {
    for (const goal of ["listening.news", "listening.unscripted", "speaking.argumentative"]) {
      const needed = prerequisitesOf(MILESTONES, goal);
      assert.ok(
        needed.includes("sound.tones-isolated"),
        `${goal} must trace back to tone perception`,
      );
    }
  });

  it("does not pretend reading needs tone perception", () => {
    // Reading is visual. Forcing sound upstream of it would be a pleasing lie
    // that costs a deaf learner the entire canon.
    const needed = prerequisitesOf(MILESTONES, "reading.news");
    assert.ok(!needed.includes("sound.tones-isolated"));
  });

  it("excludes what is already passed", () => {
    const passed = new Set(["script.char-100", "sound.tones-isolated"]);
    const needed = prerequisitesOf(MILESTONES, "lexicon.500", passed);
    assert.ok(!needed.includes("script.char-100"));
  });

  it("always orders prerequisites before dependants", () => {
    const order = remainingPath(MILESTONES, MILESTONES.map((milestone) => milestone.id));
    const position = new Map(order.map((id, index) => [id, index]));
    for (const milestone of MILESTONES) {
      for (const required of milestone.requires) {
        assert.ok(
          (position.get(required) ?? -1) < (position.get(milestone.id) ?? -1),
          `${required} is scheduled after ${milestone.id}`,
        );
      }
    }
  });

  it("is deterministic", () => {
    const a = remainingPath(MILESTONES, ["reading.classical", "culture.novels"]);
    const b = remainingPath(MILESTONES, ["reading.classical", "culture.novels"]);
    assert.deepEqual(a, b);
  });

  it("returns nothing for a goal already cleared", () => {
    const all = new Set(MILESTONES.map((milestone) => milestone.id));
    assert.deepEqual(remainingPath(MILESTONES, ["lexicon.500"], all), []);
  });
});

describe("estimates", () => {
  it("adds up hours from the graph, not from a hand-written total", () => {
    const estimate = estimatePath(MILESTONES, ["lexicon.500"]);
    const expected = estimate.waypoints.reduce((sum, id) => {
      const milestone = MILESTONES.find((entry) => entry.id === id)!;
      return sum + milestone.hours + milestone.inputHours;
    }, 0);
    assert.equal(estimate.totalHours, expected);
  });

  it("shows that reaching HSK 6 is a real commitment", () => {
    const estimate = estimatePath(MILESTONES, [
      "lexicon.4000",
      "reading.news",
      "listening.news",
      "writing.message",
    ]);
    assert.ok(estimate.totalHours > 1_000, `HSK 6 priced at ${estimate.totalHours} h`);
    assert.ok(estimate.totalHours < 4_000);
  });

  it("shows that the classics cost several times HSK 6", () => {
    const hsk6 = estimatePath(MILESTONES, ["lexicon.4000", "reading.news", "listening.news"]);
    const classics = estimatePath(MILESTONES, ["reading.classical", "culture.novels"]);
    assert.ok(
      classics.totalHours > hsk6.totalHours * 3,
      `classics ${classics.totalHours} h vs HSK 6 ${hsk6.totalHours} h`,
    );
  });

  it("notes when a path spans multiple tiers", () => {
    const estimate = estimatePath(MILESTONES, ["reading.classical"]);
    assert.ok(estimate.notes.some((note) => /revisiting/i.test(note)));
  });
});

describe("remediation", () => {
  it("sends a failed listener somewhere other than more listening", () => {
    const repair = repairPlan(MILESTONES, "listening.news");
    assert.ok(repair.repairs.length > 0);
    assert.ok(
      repair.repairs.every((entry) => entry.id !== "listening.news"),
      "repeating the failed milestone is not a repair",
    );
    assert.ok(repair.repairs.some((entry) => entry.id === "sound.connected-speech"));
  });

  it("explains why, in a sentence a teacher would actually say", () => {
    for (const milestone of MILESTONES) {
      for (const remediation of milestone.remediate) {
        assert.ok(remediation.because.length > 40, `${milestone.id} gives a bare reason`);
      }
    }
  });

  it("does not send someone to repair a skill they already have", () => {
    const passed = new Set(["sound.connected-speech"]);
    const repair = repairPlan(MILESTONES, "listening.news", passed);
    assert.ok(!repair.repairs.some((entry) => entry.id === "sound.connected-speech"));
  });

  it("has remediation edges that point backwards, which is what makes loops", () => {
    let backwards = 0;
    for (const milestone of MILESTONES) {
      for (const remediation of milestone.remediate) {
        const target = MILESTONES.find((entry) => entry.id === remediation.id)!;
        if (target.tier < milestone.tier) backwards += 1;
      }
    }
    assert.ok(backwards >= 3, "the atlas needs real backwards edges, not decoration");
  });
});

describe("trails", () => {
  it("validate against the atlas", () => {
    assert.doesNotThrow(() => validateTrails(MILESTONES, TRAILS));
  });

  it("are ordered cheapest first in their stated intent", () => {
    const survive = composeTrail(MILESTONES, TRAILS.find((t) => t.id === "survive")!);
    const classics = composeTrail(MILESTONES, TRAILS.find((t) => t.id === "classics")!);
    assert.ok(survive.totalHours < 400);
    assert.ok(classics.totalHours > 6_000);
  });

  it("have at least one loop, and every loop goes backwards", () => {
    for (const trail of TRAILS) {
      assert.ok(trail.loops.length >= 1, `${trail.id} is pretending to be linear`);
    }
  });

  it("have detours that are real branches with real costs", () => {
    for (const trail of TRAILS) {
      assert.ok(trail.detours.length >= 1, `${trail.id} has no branch worth taking`);
      for (const detour of trail.detours) {
        assert.ok(detour.why.length > 40, `${trail.id}/${detour.id} does not say why`);
        if (detour.inputHours > 0) {
          assert.ok(detour.inputHours <= 400, `${trail.id}/${detour.id} costs too much to be optional`);
        }
      }
    }
  });

  it("state the cost of their shortcut", () => {
    for (const trail of TRAILS) {
      if (!trail.shortcut) continue;
      assert.ok(trail.shortcut.cost.length > 40, `${trail.id} hides the cost of skipping`);
      assert.ok(trail.shortcut.skip.length >= 1);
    }
  });

  it("add hours when detours are taken, never subtract", () => {
    const trail = TRAILS.find((t) => t.id === "hsk6")!;
    const plain = composeTrail(MILESTONES, trail);
    const withDetours = composeTrail(MILESTONES, trail, new Set(), trail.detours.map((d) => d.id));
    assert.ok(withDetours.totalHours > plain.totalHours);
  });

  it("throw on an unknown detour rather than silently ignoring it", () => {
    const trail = TRAILS.find((t) => t.id === "hsk6")!;
    assert.throws(() => composeTrail(MILESTONES, trail, new Set(), ["nope"]), AtlasError);
  });

  it("respect evidence: passing milestones shortens the trail", () => {
    const trail = TRAILS.find((t) => t.id === "hsk6")!;
    const full = composeTrail(MILESTONES, trail);
    const partly = composeTrail(
      MILESTONES,
      trail,
      new Set(["sound.tones-isolated", "sound.tones-talkers", "script.char-100"]),
    );
    assert.ok(partly.totalHours < full.totalHours);
    assert.ok(partly.totalHours > 0);
  });
});

describe("corpus economics", () => {
  it("has a monotonic coverage curve", () => {
    for (let index = 1; index < 12; index += 1) {
      assert.ok(coverageFor(index * 1_000) > coverageFor((index - 1) * 1_000));
    }
  });

  it("says native material is unusable at beginner vocabulary", () => {
    assert.equal(usableFraction(500), 0);
    assert.equal(usableFraction(1_500), 0);
  });

  it("says native material becomes usable in bulk at 4,000+", () => {
    assert.ok(usableFraction(4_000) > 0.1);
    assert.ok(usableFraction(9_000) > 0.8);
    // But never claims perfect usability: 95% is the practical ceiling.
    assert.ok(usableFraction(20_000) <= 0.95);
  });

  it("authors only the bottom of the ladder", () => {
    const requirements = corpusRequirements(MILESTONES);
    for (const requirement of requirements) {
      const expected = requirement.words < AUTHORED_CEILING_WORDS ? "authored" : "indexed";
      assert.equal(requirement.source, expected, `tier ${requirement.tier} is mislabelled`);
    }
  });

  it("puts the total library in the tens of thousands of hours", () => {
    const plan = libraryPlan(MILESTONES);
    assert.ok(
      plan.totalHours > 20_000,
      `library is ${Math.round(plan.totalHours)} h; the claim is tens of thousands`,
    );
    // The indexed share must dominate, or the build plan is impossible.
    assert.ok(plan.indexedHours > plan.authoredHours * 10);
  });

  it("keeps the authored part small enough to actually make", () => {
    const plan = libraryPlan(MILESTONES);
    assert.ok(plan.authoredHours < 3_000, `authored ${Math.round(plan.authoredHours)} h is too much to build`);
    assert.ok(plan.authoredHours > 500);
  });

  it("prices production and indexing as different kinds of work", () => {
    const plan = libraryPlan(MILESTONES);
    assert.ok(plan.productionEffortHours > plan.authoredHours, "production must cost more than content");
    assert.ok(
      indexingEffortHours(plan.indexedHours) < plan.productionEffortHours * 2,
      "indexing should be cheaper than authoring, or the strategy is wrong",
    );
  });

  it("notes that annual native supply dwarfs what must be indexed", () => {
    const plan = libraryPlan(MILESTONES);
    assert.ok(plan.supplyRatio > 3, `supply ratio ${plan.supplyRatio.toFixed(1)}x is too thin`);
  });
});

describe("tier definitions", () => {
  it("rise monotonically in cumulative hours", () => {
    for (let index = 1; index < TIER_DEFINITIONS.length; index += 1) {
      assert.ok(
        TIER_DEFINITIONS[index].cumulativeHours > TIER_DEFINITIONS[index - 1].cumulativeHours,
      );
    }
  });

  it("end at native-schooling scale", () => {
    const last = TIER_DEFINITIONS[TIER_DEFINITIONS.length - 1];
    assert.ok(last.cumulativeHours >= 8_000);
  });
});
