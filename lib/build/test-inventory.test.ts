import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * The suite's own inventory.
 *
 * `tsx --test <path>` prints "Could not find …" and **exits 0** when the path
 * does not exist. So a test file that is missing — never committed, renamed,
 * or excluded by a gitignore rule — is reported as a clean run. That is how
 * `lib/build/hermetic-fonts.test.ts` stayed green in CI for its whole life
 * while not being in the repository at all: a bare `build` pattern in
 * .gitignore matched the directory it lived in.
 *
 * This test fails when `package.json` names a test file that is not on disk.
 * It cannot catch a file that exists locally but is not tracked — nothing can,
 * from inside the checkout — but CI runs this same list from a fresh clone, so
 * the failure surfaces there.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function listedTests(): string[] {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    scripts?: Record<string, string>;
  };
  const script = pkg.scripts?.test ?? "";
  return script.split(/\s+/).filter((token) => token.includes(".test."));
}

describe("test inventory", () => {
  it("has a non-trivial list of test files", () => {
    assert.ok(listedTests().length > 20, "the test script should list the suite explicitly");
  });

  it("names only files that exist", () => {
    const missing = listedTests().filter((file) => !existsSync(join(ROOT, file)));
    assert.deepEqual(missing, [], "package.json lists test files that are not on disk");
  });

  it("has no test file that the script forgot to list", async () => {
    // The inverse mistake: a test written but never added to the script, which
    // therefore never runs anywhere.
    const { readdirSync } = await import("node:fs");
    const found: string[] = [];

    function walk(dir: string): void {
      for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".test.ts")) found.push(path);
      }
    }

    walk("lib");
    walk("scripts");
    walk("components");

    const listed = new Set(listedTests());
    assert.deepEqual(found.filter((file) => !listed.has(file)).sort(), []);
  });
});
