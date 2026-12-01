import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * Regression guards for a report a learner actually pasted back to us:
 *
 *   "You will start at HSK X, unit Y"           -> an unfilled placeholder
 *   "HSK 16 / 6 (100%)"                         -> band and score merging
 *   "HSK 3ESTIMATE5 / 7 (71%)"                  -> badge spliced into the text
 *
 * The cause of the second two was adjacent inline spans holding three
 * different facts. Band results are tabular data, so they are a real table
 * with a row header and column headers.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

describe("placement report copy", () => {
  it("never renders template placeholders for the band or unit", () => {
    const sources = [
      read("app/(app)/placement/page.tsx"),
      read("components/placement/PlacementTest.tsx"),
      read("components/placement/PlacementBanner.tsx"),
    ];
    for (const source of sources) {
      assert.doesNotMatch(source, /\bHSK X\b/);
      assert.doesNotMatch(source, /\bunit Y\b/);
    }
  });

  it("lays band results out as a table with a row header", () => {
    const source = read("components/placement/PlacementTest.tsx");
    assert.match(source, /<table\b/);
    assert.match(source, /scope="row"/);
    assert.match(source, /scope="col"/);
  });
});
