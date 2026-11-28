import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * Guards for what reaches the browser.
 *
 * These are build-time invariants, not behaviour: they catch a regression that
 * no test would otherwise notice, because the cost shows up as bytes on a page
 * far from the import.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      files.push(...sourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

describe("client bundle", () => {
  it("never imports the pinyin dictionary at module scope in client code", () => {
    // `pinyin-pro` is ~400 KB of polyphone readings. A static import in a
    // client component put it in the shared nav bundle, so 48 routes shipped it
    // to every visitor for an opt-in reading mode. `await import(...)` keeps it
    // in its own chunk; a static import puts it back on every page.
    const client = [...sourceFiles("components"), ...sourceFiles("lib")];
    const offenders: string[] = [];

    for (const file of client) {
      const source = readFileSync(join(ROOT, file), "utf8");
      if (!source.includes("'use client'") && !source.includes('"use client"')) continue;
      // `import ... from "pinyin-pro"` but not `import("pinyin-pro")`.
      if (/^\s*import\s[^;\n]*from\s+["']pinyin-pro["']/m.test(source)) offenders.push(file);
    }

    assert.deepEqual(offenders, []);
  });

  it("keeps the pinyin reader itself as the only dynamic entry point", () => {
    const reader = readFileSync(join(ROOT, "lib/i18n/pinyin-reader.ts"), "utf8");
    assert.match(reader, /await import|import\(["']pinyin-pro["']\)/);
    assert.match(reader, /let readerPromise/);
  });
});
