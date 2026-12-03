import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ExamAttempt } from "./attempts";
import { parseAttempts } from "./attempts";
import {
  PACK_FORMAT,
  PACK_VERSION,
  buildPack,
  parsePack,
  perBand,
  poolPacks,
  type CalibrationPack,
} from "./pack";

/**
 * A genuinely valid attempt, matching what `parseAttempts` accepts, so these
 * tests cannot pass on a shape the browser would have rejected before it ever
 * reached `buildPack`.
 */
function attempt(
  id: string,
  band: number,
  passed: boolean,
  finishedAt = "2026-12-01T10:00:00.000Z",
): ExamAttempt {
  return {
    id,
    paperId: `hsk${band}-mock-a`,
    band,
    label: `HSK ${band} mock A`,
    startedAt: finishedAt,
    finishedAt,
    score: {
      points: passed ? 13 : 6,
      maxPoints: 20,
      share: passed ? 0.65 : 0.3,
      passShare: 0.6,
      passed,
    },
    sections: [
      { kind: "reading", label: "Reading", correct: 9, total: 14, share: 0.64, secondsUsed: 600 },
    ],
    seconds: 1200,
    items: [
      {
        id: "q1",
        kind: "choice",
        section: "reading",
        correct: passed,
        given: "A",
        expected: "A",
        correctIndex: 0,
        options: ["A", "B", "C", "D"],
      },
    ],
  };
}

function packOf(entries: CalibrationPack["entries"], build = "build-a"): CalibrationPack {
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    build,
    generated: "2026-12-01",
    entries,
  };
}

describe("building a calibration pack", () => {
  it("records the probability shown before each attempt, not the final score", () => {
    const pack = buildPack(
      [
        attempt("a", 1, false, "2026-12-01T10:00:00.000Z"),
        attempt("b", 1, true, "2026-12-02T10:00:00.000Z"),
      ],
      { build: "build-a" },
    );
    assert.equal(pack.entries.length, 2);
    // The first prediction is the prior, because nothing came before it.
    assert.ok(pack.entries[0]!.probability > 0 && pack.entries[0]!.probability < 1);
    // A loss moves the second prediction down, which is the whole point of an
    // online estimate: the second entry is not the same number.
    assert.ok(pack.entries[1]!.probability < pack.entries[0]!.probability);
    assert.equal(pack.entries[0]!.outcome, 0);
    assert.equal(pack.entries[1]!.outcome, 1);
  });

  it("carries no identifiers, only band, date, probability and outcome", () => {
    const pack = buildPack([attempt("secret-attempt-id", 3, true)], { build: "build-a" });
    const serialised = JSON.stringify(pack);
    assert.doesNotMatch(serialised, /secret-attempt-id/);
    assert.doesNotMatch(serialised, /hsk3-mock-a/);
    assert.doesNotMatch(serialised, /@/);
    assert.deepEqual(Object.keys(pack.entries[0]!).sort(), [
      "band",
      "date",
      "outcome",
      "probability",
    ]);
    // The timestamp is cut to a date: the time of day is not evidence.
    assert.equal(pack.entries[0]!.date, "2026-12-01");
  });

  it("works on attempts that survived storage validation", () => {
    // The fixture is a real attempt shape, so this also pins the join between
    // what `parseAttempts` accepts and what the export reads.
    const stored = parseAttempts(JSON.stringify([attempt("a", 2, true), attempt("b", 2, false)]));
    assert.equal(stored.length, 2, "fixture must be storable, or the export reads nothing");
    const pack = buildPack(stored, { build: "build-a" });
    assert.equal(pack.entries.length, 2);
  });

  it("is empty rather than padded when nothing has been finished", () => {
    const pack = buildPack([], { build: "build-a" });
    assert.deepEqual(pack.entries, []);
  });

  it("skips an attempt whose timestamp cannot be dated", () => {
    const pack = buildPack([attempt("a", 1, true, "not-a-date")], { build: "build-a" });
    assert.deepEqual(pack.entries, []);
  });
});

describe("parsing a pack", () => {
  it("round-trips what it wrote", () => {
    const pack = buildPack([attempt("a", 2, true)], { build: "build-a" });
    const parsed = parsePack(JSON.stringify(pack));
    assert.ok(!("error" in parsed));
    if ("error" in parsed) return;
    assert.deepEqual(parsed.pack.entries, pack.entries);
    assert.equal(parsed.rejected, 0);
  });

  it("refuses a file that is not a pack, rather than guessing", () => {
    for (const raw of ["not json", "[]", "{}", '{"format":"other"}']) {
      const parsed = parsePack(raw);
      assert.ok("error" in parsed, `expected a refusal for ${raw}`);
    }
  });

  it("refuses another version instead of reading it as this one", () => {
    const parsed = parsePack(
      JSON.stringify({ ...packOf([]), version: PACK_VERSION + 1 }),
    );
    assert.ok("error" in parsed);
    if (!("error" in parsed)) return;
    assert.match(parsed.error, /version/);
  });

  it("refuses a pack with no build, because pooling needs to compare them", () => {
    const parsed = parsePack(JSON.stringify({ ...packOf([]), build: "" }));
    assert.ok("error" in parsed);
  });

  it("drops invalid rows but reports how many, rather than silently trimming", () => {
    // Deliberately built as raw JSON rather than typed entries: the invalid rows
    // are the subject of the test, so they must not have to satisfy the type.
    const raw = {
      format: PACK_FORMAT,
      version: PACK_VERSION,
      build: "build-a",
      generated: "2026-12-01",
      entries: [
        { band: 1, date: "2026-12-01", probability: 0.4, outcome: 1 },
        { band: 9, date: "2026-12-01", probability: 0.4, outcome: 1 }, // band out of range
        { band: 1, date: "1 Dec", probability: 0.4, outcome: 1 }, // bad date
        { band: 1, date: "2026-12-01", probability: 1.4, outcome: 1 }, // probability > 1
        { band: 1, date: "2026-12-01", probability: 0.4, outcome: 2 }, // not 0 or 1
        null,
      ],
    };
    const parsed = parsePack(JSON.stringify(raw));
    assert.ok(!("error" in parsed));
    if ("error" in parsed) return;
    assert.equal(parsed.pack.entries.length, 1);
    assert.equal(parsed.rejected, 5);
  });
});

describe("pooling packs", () => {
  it("sums entries from the same build", () => {
    const one = packOf([{ band: 1, date: "2026-12-01", probability: 0.5, outcome: 1 }]);
    const two = packOf([{ band: 1, date: "2026-12-02", probability: 0.6, outcome: 0 }]);
    const pooled = poolPacks([one, two]);
    assert.equal(pooled.entries.length, 2);
    assert.deepEqual(pooled.builds, ["build-a"]);
    assert.deepEqual(pooled.excluded, []);
  });

  it("refuses to blend different builds, and says which it held back", () => {
    const mine = packOf([{ band: 1, date: "2026-12-01", probability: 0.5, outcome: 1 }]);
    const older = packOf(
      [
        { band: 1, date: "2026-11-01", probability: 0.5, outcome: 1 },
        { band: 1, date: "2026-11-02", probability: 0.5, outcome: 0 },
      ],
      "build-b",
    );
    const pooled = poolPacks([mine, older]);
    // A changed paper or threshold makes these probabilities incomparable.
    assert.equal(pooled.entries.length, 1);
    assert.deepEqual(pooled.excluded, [{ build: "build-b", entries: 2 }]);
    assert.deepEqual(pooled.builds, ["build-a", "build-b"]);
  });

  it("blends them only when explicitly allowed", () => {
    const mine = packOf([{ band: 1, date: "2026-12-01", probability: 0.5, outcome: 1 }]);
    const older = packOf([{ band: 2, date: "2026-11-01", probability: 0.5, outcome: 1 }], "build-b");
    const pooled = poolPacks([mine, older], { allowMixedBuilds: true });
    assert.equal(pooled.entries.length, 2);
    assert.deepEqual(pooled.excluded, []);
  });

  it("does not pick a majority build, which would make the result depend on order", () => {
    const a = packOf([], "build-a");
    const b = packOf([], "build-b");
    const forward = poolPacks([a, b]);
    const backward = poolPacks([b, a]);
    assert.deepEqual(
      forward.excluded.map((entry) => entry.build),
      ["build-b"],
    );
    assert.deepEqual(
      backward.excluded.map((entry) => entry.build),
      ["build-a"],
    );
  });
});

describe("per-band counts", () => {
  it("reports only bands with data, so an empty band is absent rather than zero", () => {
    const counts = perBand([
      { band: 1, date: "2026-12-01", probability: 0.5, outcome: 1 },
      { band: 1, date: "2026-12-02", probability: 0.5, outcome: 0 },
      { band: 4, date: "2026-12-02", probability: 0.5, outcome: 1 },
    ]);
    assert.deepEqual(counts, [
      { band: 1, count: 2 },
      { band: 4, count: 1 },
    ]);
  });
});
