import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * One list of migrations.
 *
 * `013_public_content_rls.sql` shipped and was never added to
 * `run-all-migrations.sql`, so following the documented path produced a
 * database where signed-out readers could not open a single unit — the exact
 * opposite of the product's promise. Nothing noticed, because every check in
 * the repository looked at the application, not at the list of migrations.
 *
 * This test compares three places that must agree:
 *
 *   1. the numbered scripts on disk;
 *   2. the scripts `run-all-migrations.sql` actually runs;
 *   3. the scripts `scripts/db/schema-check.ts` applies before it asserts.
 *
 * A new migration that is not in all three is drift, and drift in the migration
 * list is invisible at build time by design — `tsc` cannot see a missing `\i`.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

/** Seeds are data, not schema, and are applied by a human. */
const SEEDS = new Set([
  "scripts/002_seed_initial_lessons.sql",
  "scripts/007_seed_initial_radicals.sql",
]);

function numberedScripts(): string[] {
  return readdirSync(join(ROOT, "scripts"))
    .filter((name) => /^\d{3}_.+\.sql$/.test(name))
    .map((name) => `scripts/${name}`)
    .filter((path) => !SEEDS.has(path))
    .sort();
}

function runnerScripts(): string[] {
  const source = readFileSync(join(ROOT, "scripts/run-all-migrations.sql"), "utf8");
  return [...source.matchAll(/^\\i\s+(\S+)/gm)].map((match) => match[1]).sort();
}

function schemaCheckScripts(): string[] {
  const source = readFileSync(join(ROOT, "scripts/db/schema-check.ts"), "utf8");
  const block = source.match(/const MIGRATIONS = \[([\s\S]*?)\];/);
  assert.ok(block, "schema-check.ts must declare the migrations it applies");
  return [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]).sort();
}

describe("migration list", () => {
  const expected = numberedScripts();

  it("finds the schema migrations on disk", () => {
    // Guards the guard: a rename that broke both globs would make every
    // comparison below trivially equal.
    assert.ok(expected.length >= 8, `only found ${expected.length} migrations`);
  });

  it("runs every migration in run-all-migrations.sql", () => {
    assert.deepEqual(runnerScripts(), expected);
  });

  it("applies the same migrations in the schema check", () => {
    assert.deepEqual(schemaCheckScripts(), expected);
  });

  it("keeps seeds out of the migration list", () => {
    const runner = runnerScripts();
    for (const seed of SEEDS) {
      assert.ok(!runner.includes(seed), `${seed} is data, not schema`);
    }
  });
});
