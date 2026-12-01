import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { isMissingTable, missingTableMessage, SPINE_MIGRATION } from "./missing-table";

const ROOT = new URL("../../", import.meta.url);

describe("isMissingTable", () => {
  it("recognises Postgres and PostgREST's missing-table answers", () => {
    assert.equal(isMissingTable({ code: "42P01" }), true);
    assert.equal(isMissingTable({ code: "PGRST205" }), true);
    assert.equal(
      isMissingTable({
        code: "PGRST205",
        message: "Could not find the table 'public.hsk_item_progress' in the schema cache",
      }),
      true,
    );
    assert.equal(isMissingTable({ message: 'relation "public.hsk_words" does not exist' }), true);
  });

  it("does not swallow an ordinary failure as a missing table", () => {
    assert.equal(isMissingTable(null), false);
    assert.equal(isMissingTable({ code: "42501", message: "permission denied" }), false);
    assert.equal(isMissingTable({ message: "network error" }), false);
  });

  it("names the file that creates the table", () => {
    assert.match(missingTableMessage("hsk_item_progress"), /hsk_item_progress/);
    assert.ok(missingTableMessage("hsk_item_progress").includes(SPINE_MIGRATION));
  });
});

/**
 * The review page once told the learner to run
 * `scripts/011_hsk_spine_schema.sql`, which is an operator instruction in the
 * product and left the learner with no way to review. It now renders the device
 * deck instead, so the copy must stay free of infrastructure nouns.
 */
describe("signed-in review falls back to this browser's deck", () => {
  const page = readFileSync(new URL("app/(app)/review/page.tsx", ROOT), "utf8");

  it("does not print a migration file or a table name at the learner", () => {
    assert.doesNotMatch(page, /scripts\/011/, "the review page names a SQL migration again");
    assert.doesNotMatch(page, /public\.hsk_item_progress/, "the review page names a database table again");
  });

  it("still mounts a working queue when the account read fails", () => {
    assert.match(page, /function AccountQueueUnavailable\(\)/, "the fallback component is gone");
    const fallback = page.slice(page.indexOf("function AccountQueueUnavailable"));
    assert.ok(
      fallback.slice(0, 2000).includes("<LocalReviewSession />"),
      "the fallback no longer renders the browser queue, so a signed-in learner has nothing to review",
    );
  });
});
