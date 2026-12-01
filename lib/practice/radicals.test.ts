import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { RadicalEntrySchema } from "@/content/schema";
import {
  findRadical,
  practiceSet,
  RADICAL_COUNT,
  RADICALS,
  radicalsInPracticeOrder,
} from "@/lib/practice/radicals";

const ROOT = new URL("../../", import.meta.url);
const SEED = "scripts/007_seed_initial_radicals.sql";

/** `('人', …` — the rows of the seed's VALUES block. */
function seedRows(): Array<{ radical: string; line: string }> {
  const sql = readFileSync(new URL(SEED, ROOT), "utf8");
  return sql
    .split("\n")
    .filter((line) => /^\s*\('/.test(line))
    .map((line) => {
      const match = line.match(/^\s*\('([^']+)'/);
      assert.ok(match, `seed row has no radical: ${line}`);
      return { radical: match[1], line };
    });
}

test("the repo corpus matches the SQL seed row for row", () => {
  const rows = seedRows();
  assert.equal(rows.length, 50, "the seed no longer has 50 radicals");
  assert.equal(RADICAL_COUNT, 50);
  assert.deepEqual(
    RADICALS.map((entry) => entry.radical),
    rows.map((row) => row.radical),
    "the static corpus is missing, duplicated, or reordered against the seed",
  );
});

test("every migrated radical satisfies the corpus schema", () => {
  for (const entry of RADICALS) {
    const parsed = RadicalEntrySchema.safeParse(entry);
    assert.ok(parsed.success, `${entry.id} is malformed`);
    assert.ok(entry.story_mnemonic.trim().length > 0);
    assert.ok(entry.common_characters.length > 0);
    assert.ok(Object.keys(entry.position_variants).length > 0);
    assert.ok(entry.stroke_count > 0);
  }
});

test("no radical id or character collides", () => {
  assert.equal(new Set(RADICALS.map((entry) => entry.id)).size, RADICAL_COUNT);
  assert.equal(
    new Set(RADICALS.map((entry) => entry.radical)).size,
    RADICAL_COUNT,
  );
  assert.equal(findRadical("人")?.pinyin, "rén");
  assert.equal(findRadical("not-a-radical"), null);
});

test("a practice set exists without any network access", () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("network access attempted while loading radicals");
  };
  try {
    const set = practiceSet();
    assert.equal(set.length, 50);
    assert.equal(set[0]?.radical, "人");
    assert.ok(set.every((entry) => entry.mastery === 0));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("a failed or partial account copy cannot remove a radical", () => {
  const partial = new Map([["人", { mastery: 3 }]]);
  const set = practiceSet(partial);
  assert.equal(set.length, 50);
  assert.equal(set.find((entry) => entry.id === "人")?.mastery, 3);
  assert.equal(set.find((entry) => entry.id === "口")?.mastery, 0);
});

test("practice order is stable and starts at level 1", () => {
  const ordered = radicalsInPracticeOrder();
  assert.equal(ordered.length, 50);
  assert.deepEqual(
    ordered.map((entry) => entry.id).sort(),
    [...RADICALS.map((entry) => entry.id)].sort(),
  );
  for (let index = 1; index < ordered.length; index += 1) {
    assert.ok(
      ordered[index - 1].unlocked_at_level <= ordered[index].unlocked_at_level,
      "unlocked level decreases in practice order",
    );
  }
  assert.equal(ordered[0]?.unlocked_at_level, 1);
});

test("the learning view opens on a radical instead of an empty column", () => {
  // The first radical is level 1, so the detail column can render real content
  // for a brand-new learner. Initialising the selection to null left two
  // thirds of the page blank until something was clicked (measured: a 191px
  // card inside a 924px column).
  const source = readFileSync(
    new URL("components/learning/UnifiedLearningInterface.tsx", ROOT),
    "utf8",
  );
  assert.ok(
    /useState<RadicalEntry \| null>\(\s*\(\) => radicals\[0\] \?\? null,?\s*\)/.test(source),
    "the learning view must select the first radical on load",
  );
  assert.equal(radicalsInPracticeOrder()[0]?.unlocked_at_level, 1);
});
