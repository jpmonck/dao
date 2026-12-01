import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getManifest } from "../content/load";
import { readingTable } from "../reading/corpus";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  absolute,
  siteUrl,
} from "./meta";

/**
 * The head of every document.
 *
 * A meta description is the only sentence most visitors read before deciding
 * whether to open the page, and it is the one place where a count can go stale
 * invisibly: add ten units and the description still says 175 for a year. These
 * tests read the count back from the spine, and hold the length to what a search
 * result actually shows.
 */

function withEnv<T>(key: string, value: string | undefined, run: () => T): T {
  const previous = process.env[key];
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
}

describe("the site address", () => {
  it("is an origin with no trailing slash", () => {
    const url = withEnv("NEXT_PUBLIC_SITE_URL", undefined, () =>
      withEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined, siteUrl),
    );
    assert.match(url, /^https?:\/\/[^/]+$/, "siteUrl must be an origin, not a path");
    assert.ok(!url.endsWith("/"), "a trailing slash would double in every join");
  });

  it("prefers the explicit address, and strips what a paste adds", () => {
    assert.equal(
      withEnv("NEXT_PUBLIC_SITE_URL", "https://dao.example/", siteUrl),
      "https://dao.example",
    );
  });

  it("uses the host's production domain when one is provided", () => {
    assert.equal(
      withEnv("NEXT_PUBLIC_SITE_URL", undefined, () =>
        withEnv("VERCEL_PROJECT_PRODUCTION_URL", "dao.example", siteUrl),
      ),
      "https://dao.example",
    );
  });

  it("joins paths without doubling or dropping the slash", () => {
    const base = "https://dao.example";
    assert.equal(absolute("/", base), "https://dao.example/");
    assert.equal(absolute("/hsk", base), "https://dao.example/hsk");
    assert.equal(absolute("/hsk", `${base}/`), "https://dao.example/hsk");
  });
});

describe("the document head", () => {
  it("names the product in the title and fits a search result", () => {
    assert.ok(SITE_TITLE.includes(SITE_NAME));
    assert.ok(
      SITE_TITLE.length <= 60,
      `the title is ${SITE_TITLE.length} characters; a result line shows about 60`,
    );
  });

  it("keeps the description within the visible excerpt", () => {
    assert.ok(
      SITE_DESCRIPTION.length >= 120,
      "too short to say what the app is",
    );
    assert.ok(
      SITE_DESCRIPTION.length <= 160,
      `the description is ${SITE_DESCRIPTION.length} characters; Google truncates past about 160`,
    );
  });

  it("counts what is actually on disk", () => {
    const units = getManifest().counts.units;
    const readings = readingTable().length;
    assert.ok(
      SITE_DESCRIPTION.includes(String(units)),
      `the description must state the real unit count (${units})`,
    );
    assert.ok(
      SITE_DESCRIPTION.includes(String(readings)),
      `the description must state the real reading count (${readings})`,
    );
  });

  it("sells nothing and gates nothing", () => {
    for (const [label, pattern] of [
      ["a paywall", /\bpaywall\b|\bpricing\b|\bpremium\b/i],
      ["a trial", /\bfree trial\b|\btrial period\b/i],
      ["an upgrade", /\bupgrade (?:to|now|your|today)\b|\bpro plan\b/i],
      ["a gate", /\bsign in to (?:continue|unlock|access|start|view)\b/i],
    ] as const) {
      assert.doesNotMatch(SITE_DESCRIPTION, pattern, `the description advertises ${label}`);
    }
    assert.match(SITE_DESCRIPTION, /free/i);
    assert.match(SITE_DESCRIPTION, /browser/i, "progress lives in the browser and the head should say so");
  });
});
