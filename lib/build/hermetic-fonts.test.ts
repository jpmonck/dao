import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

/**
 * `next/font/google` downloads web fonts while the app builds. When
 * fonts.gstatic.com is unreachable the whole production build fails, which
 * makes CI depend on a third party that has nothing to do with the code.
 * Fonts ship inside the `geist` package instead, so nothing is fetched.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      files.push(...sourceFiles(path));
    } else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) {
      files.push(path);
    }
  }
  return files;
}

describe("build hermeticity", () => {
  it("never imports fonts from the Google font loader", () => {
    const offenders = [...sourceFiles("app"), ...sourceFiles("components")].filter((file) =>
      readFileSync(join(ROOT, file), "utf8").includes("next/font/google"),
    );
    assert.deepEqual(offenders, []);
  });

  it("uses the locally bundled Geist sans font", () => {
    const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
    assert.match(layout, /from ["']geist\/font\/sans["']/);
  });

  it("does not ship the Geist Mono webfont", () => {
    // Two variable fonts were preloaded on every page. Nothing in the app
    // renders monospace, so the second one was 68 KB of dead weight — and a
    // preload, which pushed back first paint. Kept as a test because it is
    // invisible in review: the import looks harmless.
    const layout = readFileSync(join(ROOT, "app/layout.tsx"), "utf8");
    assert.doesNotMatch(layout, /geist\/font\/mono/);

    const css = readFileSync(join(ROOT, "app/globals.css"), "utf8");
    assert.doesNotMatch(css, /--font-geist-mono/);
  });
});
