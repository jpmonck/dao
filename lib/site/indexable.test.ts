import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import { getGrammarPoints, getUnits } from "../content/load";
import { readingTable } from "../reading/corpus";
import { bandSlug, indexablePages } from "./indexable";

/**
 * The sitemap is an inventory, so it has to stay true to the shelves.
 *
 * The failure this prevents is quiet: content grows, the sitemap does not, and
 * a year of free lessons is invisible to the only channel that brings strangers
 * in. It also holds the other direction — a path in the map that no route
 * answers is a 404 submitted to a crawler on purpose.
 */

const ROOT = new URL("../../", import.meta.url).pathname;

const PRIVATE = [
  "/dashboard",
  "/profile",
  "/conversation/history",
  "/settings",
  "/api/",
  "/auth/",
];

describe("the sitemap", () => {
  const pages = indexablePages();
  const paths = pages.map((page) => page.path);

  it("lists the whole curriculum", () => {
    const units = getUnits();
    const readings = readingTable();
    const grammar = getGrammarPoints();

    for (const unit of units) {
      assert.ok(paths.includes(`/hsk/unit/${unit.id}`), `the sitemap is missing unit ${unit.id}`);
    }
    for (const reading of readings) {
      assert.ok(paths.includes(`/read/${reading.id}`), `the sitemap is missing reading ${reading.id}`);
    }
    for (const point of grammar) {
      assert.ok(paths.includes(`/grammar/${point.id}`), `the sitemap is missing grammar ${point.id}`);
    }

    assert.equal(
      paths.length,
      pages.length,
      "a duplicated path wastes a line and splits the crawl budget",
    );
    assert.equal(new Set(paths).size, paths.length, "the sitemap lists a path twice");
    assert.ok(paths.length > 1000, `only ${paths.length} pages listed; the content is larger`);
  });

  it("keeps one person's pages out of the index", () => {
    for (const path of paths) {
      for (const privatePath of PRIVATE) {
        assert.ok(
          !path.startsWith(privatePath),
          `${path} is private state and must not be submitted`,
        );
      }
    }
  });

  it("lists seven band pages, with band 7 filed as 7-9", () => {
    for (const band of [1, 2, 3, 4, 5, 6, 7]) {
      assert.ok(paths.includes(`/hsk/${bandSlug(band)}`), `band ${band} is missing`);
    }
    assert.ok(!paths.includes("/hsk/7"), "/hsk/7 is not a route; band 7 is /hsk/7-9");
  });

  it("writes paths a router can answer", () => {
    for (const path of paths) {
      assert.match(path, /^\//, `${path} must be root-relative`);
      assert.ok(!path.endsWith("/") || path === "/", `${path} has a trailing slash`);
      assert.ok(!/[?#]/.test(path), `${path} carries a query or fragment`);
      assert.ok(!/\s/.test(path), `${path} contains whitespace`);
    }
  });

  it("only names hubs that exist on disk", () => {
    // The dynamic entries are generated from the content itself; a hub is
    // hand-written, so it is the half that can rot.
    const hubs = paths.filter(
      (path) =>
        !path.startsWith("/hsk/unit/") &&
        !path.startsWith("/read/") &&
        !path.startsWith("/grammar/") &&
        !/^\/hsk\/\d/.test(path),
    );
    for (const hub of hubs) {
      const file = hub === "/" ? "app/page.tsx" : `app/(app)${hub}/page.tsx`;
      assert.ok(
        existsSync(join(ROOT, file)),
        `${hub} is in the sitemap but ${file} does not exist`,
      );
    }
  });

  it("orders hubs above the pages they lead to", () => {
    const byPath = new Map(pages.map((page) => [page.path, page.priority]));
    assert.ok((byPath.get("/") ?? 0) > (byPath.get("/hsk") ?? 1));
    assert.ok((byPath.get("/hsk") ?? 0) > (byPath.get("/hsk/unit/hsk1-u001") ?? 1));
  });

  it("is what app/sitemap.ts serves", () => {
    const source = readFileSync(join(ROOT, "app/sitemap.ts"), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );
    assert.match(source, /indexablePages\(\)/);
    assert.match(source, /absolute\(page\.path\)/);
    assert.match(source, /force-static/, "the map must not be regenerated per request");
    assert.doesNotMatch(
      source,
      /lastModified/,
      "the only date available is the build's; a redeploy is not a modification",
    );
  });
});

describe("robots.txt", () => {
  const source = readFileSync(join(ROOT, "app/robots.ts"), "utf8");

  it("points crawlers at the sitemap", () => {
    assert.match(source, /sitemap:/);
    assert.match(source, /\/sitemap\.xml/);
  });

  it("disallows the pages whose subject is one person", () => {
    for (const path of ["/dashboard", "/profile", "/conversation/history", "/api/", "/auth/"]) {
      assert.ok(source.includes(`"${path}"`), `robots.txt does not disallow ${path}`);
    }
  });

  it("repeats the rules for googlebot instead of assuming inheritance", () => {
    assert.match(source, /googleBot/);
  });
});
