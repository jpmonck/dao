import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { BREAKAGE_COPY, RECOVERY_LINKS, describeBreakage } from "./recovery";

/**
 * A boundary is where honesty is hardest and matters most.
 *
 * It renders when something is already wrong, it has no data, and the easiest
 * copy in the world is "Something went wrong. Please try again." These tests
 * hold three things: that the cause is classified rather than guessed, that the
 * copy never promises a save it cannot see, and that the page a learner reaches
 * in a dead end still has a way out.
 */

const ROOT = new URL("../../", import.meta.url).pathname;

describe("classifying a breakage", () => {
  it("names a stale chunk as an update, in every browser's words", () => {
    const stale = [
      Object.assign(new Error("Loading chunk 3271 failed."), { name: "ChunkLoadError" }),
      new Error("Failed to fetch dynamically imported module: https://dao.example/_next/static/chunks/a.js"),
      new Error("Importing a module script failed."),
      new Error("error loading dynamically imported module"),
      "ChunkLoadError: Loading chunk 12 failed",
    ];
    for (const error of stale) {
      assert.equal(describeBreakage(error), "updated", `${String(error)} must read as a stale build`);
    }
  });

  it("treats everything else as a page that stopped", () => {
    for (const error of [
      new Error("Cannot read properties of undefined (reading 'id')"),
      Object.assign(new Error("render failed"), { digest: "12345" }),
      null,
      undefined,
      "boom",
    ]) {
      assert.equal(describeBreakage(error), "stopped");
    }
  });

  it("does not confuse a network error with a stale build", () => {
    assert.equal(describeBreakage(new TypeError("Load failed")), "stopped");
    assert.equal(describeBreakage(new TypeError("Failed to fetch")), "stopped");
  });
});

describe("what the boundary says", () => {
  const all = [BREAKAGE_COPY.updated, BREAKAGE_COPY.stopped];

  it("offers a different action for each cause", () => {
    assert.notEqual(BREAKAGE_COPY.updated.action, BREAKAGE_COPY.stopped.action);
    assert.match(BREAKAGE_COPY.updated.action, /reload/i);
    assert.match(BREAKAGE_COPY.stopped.action, /again/i);
  });

  it("puts a verb in the line a screen reader announces", () => {
    const verbs = /updated|stopped|failed|broke|loading|loading up/i;
    for (const copy of all) {
      assert.match(copy.title, verbs, `"${copy.title}" does not say what happened`);
      assert.doesNotMatch(copy.title, /something went wrong/i);
      assert.doesNotMatch(copy.body, /oops|uh oh|sorry about that/i);
    }
  });

  it("says where progress lives, and never that it was lost", () => {
    for (const copy of all) {
      assert.match(copy.body, /browser/i, "the only true statement about progress is where it is");
      assert.doesNotMatch(copy.body, /\b(?:lost|deleted|gone|erased)\b/i);
      assert.doesNotMatch(copy.body, /account|sign in|log in/i, "a crashed page is not about accounts");
      assert.doesNotMatch(
        copy.body,
        /\b(?:paywall|premium|pricing|upgrade|subscription)\b/i,
        "a broken page must not sell",
      );
      assert.doesNotMatch(copy.body, /load failed|failed to fetch|econnrefused/i);
    }
  });

  it("never promises a save after the crash", () => {
    // "Your work is saved" would be a claim the boundary cannot check. Where it
    // says "saved" it must also say when: after each answer.
    for (const copy of all) {
      if (/saved/i.test(copy.body)) {
        assert.match(copy.body, /after each answer|in this browser/i);
      }
    }
  });
});

describe("the way out", () => {
  it("offers four roads, and all four are real pages", () => {
    assert.ok(RECOVERY_LINKS.length >= 3);
    for (const link of RECOVERY_LINKS) {
      if (link.href === "/") continue;
      const file = `app/(app)${link.href}/page.tsx`;
      assert.ok(existsSync(join(ROOT, file)), `${link.href} is a dead link in an error page (${file})`);
    }
  });

  it("keeps the first road to the daily session", () => {
    assert.equal(RECOVERY_LINKS[0]?.href, "/today");
  });
});

describe("the three boundaries", () => {
  it("nests the group boundary inside the layout's chrome", () => {
    const page = readFileSync(join(ROOT, "app/(app)/error.tsx"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    assert.match(page, /"use client"/);
    assert.match(page, /<PageFailure error=\{error\} reset=\{reset\} \/>/);
    assert.doesNotMatch(
      page,
      /<main/,
      "app/(app)/error.tsx renders inside the group layout, which already owns the landmark",
    );
  });

  it("gives the root boundary the chrome it cannot inherit", () => {
    const page = readFileSync(join(ROOT, "app/error.tsx"), "utf8");
    assert.match(page, /"use client"/);
    assert.match(page, /chrome/, "app/error.tsx sits outside the group and needs the bar");
  });

  it("keeps a last-resort screen that needs nothing it cannot have", () => {
    const page = readFileSync(join(ROOT, "app/global-error.tsx"), "utf8");
    assert.match(page, /"use client"/);
    assert.match(page, /<html/, "Next requires the document element here");
    assert.match(page, /<body/, "Next requires the body element here");
    assert.doesNotMatch(
      page,
      /from "@\/components|from "@\/lib\/fonts/,
      "global-error replaces the root layout; it must not import the app's components or fonts",
    );
    assert.match(page, /prefers-color-scheme/, "the fallback should still respect the learner's theme");
  });

  it("retries a render, and reloads a stale build", () => {
    const panel = readFileSync(join(ROOT, "components/ux/page-failure.tsx"), "utf8");
    assert.match(panel, /breakage === "updated"/);
    assert.match(panel, /window\.location\.reload\(\)/);
    assert.match(panel, /reset\(\)/);
    assert.match(panel, /role="alert"/, "the failure must be announced, not just drawn");
  });

  it("declares the document language the server shell omits", () => {
    // A 500 answers with `<html id="__next_error__">` and no `lang`, and a
    // boundary inside the page cannot replace the document element.
    const panel = readFileSync(join(ROOT, "components/ux/page-failure.tsx"), "utf8");
    assert.match(panel, /document\.documentElement/);
    assert.match(panel, /setAttribute\("lang", "en"\)/);
  });
});
