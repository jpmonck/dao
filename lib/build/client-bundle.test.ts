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

/** Comments blanked out, character positions preserved. */
function withoutComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/(^|\n)(\s*)\/\/[^\n]*/g, (line, lead: string) => lead + " ".repeat(line.length - lead.length));
}

/**
 * Every module a file loads eagerly: `import x from "y"` and `import "y"`.
 * `import type` is erased by the compiler, so it is not an edge. A dynamic
 * `import()` is a separate chunk and is deliberately not followed — it costs
 * nothing on first paint, which is what these guards are about.
 */
function staticImports(source: string): string[] {
  const clean = withoutComments(source);
  const specifiers: string[] = [];
  const named = /(?:^|[\n;])\s*import\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/g;
  for (const match of clean.matchAll(named)) specifiers.push(match[2]!);
  const naked = /(?:^|[\n;])\s*import\s+["']([^"']+)["']/g;
  for (const match of clean.matchAll(naked)) specifiers.push(match[1]!);
  return specifiers;
}

const CANDIDATE_SUFFIXES = [".ts", ".tsx", "/index.ts", "/index.tsx"];

/** `@/lib/x` or `./x` -> the file on disk, or null for a package. */
function resolveModule(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = specifier.slice(2);
  else if (specifier.startsWith(".")) {
    const joined = join(fromFile.split("/").slice(0, -1).join("/"), specifier);
    base = joined.replace(/^\.\//, "");
  } else return null;

  const normalised = base.replace(/\/+/g, "/");
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = `${normalised}${suffix}`;
    if (readdirSyncSafe(candidate)) return candidate;
  }
  const asFile = normalised.replace(/\/$/, "");
  return readdirSyncSafe(asFile) && /\.(ts|tsx)$/.test(asFile) ? asFile : null;
}

function readdirSyncSafe(path: string): boolean {
  try {
    return readFileSync(join(ROOT, path), "utf8") !== undefined;
  } catch {
    return false;
  }
}

/**
 * The files a browser loads eagerly, walked from the `"use client"` entries.
 *
 * A client component's import graph is what ships to the learner. Following it
 * is the only way to know whether a module that *looks* server-side — a band
 * helper in `lib/session` — is in fact evaluated in the browser. Static
 * reasoning about directory names gets this wrong in both directions.
 */
function clientGraph(): Set<string> {
  const entries = [...sourceFiles("app"), ...sourceFiles("components")].filter((file) =>
    /^\s*["']use client["']/m.test(withoutComments(readFileSync(join(ROOT, file), "utf8"))),
  );

  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(join(ROOT, file), "utf8");
    for (const specifier of staticImports(source)) {
      const resolved = resolveModule(file, specifier);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return seen;
}

/**
 * One import statement, anchored at a line start, whose clause cannot contain a
 * `;` or a quote — so the match can never run from an earlier import into this
 * one and read its clause as a value import.
 */
const RUNTIME_SCHEMA_IMPORT =
  /(?:^|\n)[ \t]*import\s+([^;"']*?)\s+from\s+["']@\/content\/schema["']/g;

/** Does this module import a *value* from the zod contracts module? */
function evaluatesContracts(source: string): boolean {
  for (const match of withoutComments(source).matchAll(RUNTIME_SCHEMA_IMPORT)) {
    const clause = (match[1] ?? "").trim();
    if (clause.startsWith("type ")) continue;
    if (clause.startsWith("{") && clause.endsWith("}")) {
      const names = clause
        .slice(1, -1)
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
      if (names.length > 0 && names.every((name) => name.startsWith("type "))) continue;
    }
    return true;
  }
  return false;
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

  /**
   * The account library (`@supabase/supabase-js`) is ~250 kB of client code.
   * It used to be a static import in the navigation bar, so every anonymous
   * reader of every free lesson downloaded it to be told "signed out". The
   * shell now asks the session-cookie question first and imports on demand;
   * these are the surfaces where a static import would put it back.
   */
  it("loads the account library only where a session exists", () => {
    const shell = [
      "components/layout/main-nav.tsx", // present on every route
      "components/game/AchievementSystem.tsx", // /learn, /progress, /features, /dashboard
      "components/lesson-content.tsx", // every lesson page
      "components/radicals/RadicalDetailView.tsx", // /learn's detail panel
      "components/settings/account-card.tsx", // /settings, which is device preferences
    ];

    for (const file of shell) {
      const source = readFileSync(join(ROOT, file), "utf8");
      assert.doesNotMatch(
        source,
        /^\s*import\s[^;\n]*from\s+["']@\/lib\/supabase\/client["']/m,
        `${file} imports the account client statically; use \`await import()\` behind a session check`,
      );
    }

    const nav = readFileSync(join(ROOT, "components/layout/main-nav.tsx"), "utf8");
    assert.match(nav, /hasSessionCookie\(\)/, "the nav must ask before fetching the client");

    const card = readFileSync(join(ROOT, "components/settings/account-card.tsx"), "utf8");
    assert.match(card, /hasSessionCookie\(\)/, "the account card must ask before fetching the client");
  });

  /**
   * `content/schema.ts` defines zod contracts at module scope. Importing even a
   * band label from it evaluates every schema, which put ~110 kB of validator
   * into `/today` and `/learn`. The pure constants live in `content/bands.ts`.
   */
  it("keeps the content validator out of learner-facing modules", () => {
    const files = [
      "components/study/today-view.tsx",
      "lib/practice/radicals.ts",
    ];
    const constants = "BAND_LABELS|BAND_SIZES|BAND_UNIT_SIZE|BAND_TARGET_MINUTES|HSK_BANDS|bandCounts";

    for (const file of files) {
      const source = readFileSync(join(ROOT, file), "utf8");
      const bad = new RegExp(
        `import\\s*\\{[^}]*\\b(?:${constants})\\b[^}]*\\}\\s*from\\s*["']@/content/schema["']`,
      );
      assert.doesNotMatch(
        source,
        bad,
        `${file} reads band constants through the zod module; import them from "@/content/bands"`,
      );
    }
  });

  /**
   * The same mistake, one module deeper.
   *
   * `lib/session/spine.ts` imported `HSK_BANDS` from `@/content/schema` to walk
   * the bands, and `components/study/today-view.tsx` imports `locateOnSpine`
   * from it. So /today — the page a beginner opens first, every day — shipped
   * 31 kB of gzipped zod to evaluate seven numbers.
   *
   * The check is the client graph, not a directory: most of `lib/` is
   * server-only (`lib/content/load.ts` imports `node:fs`), and several of those
   * files legitimately validate contracts. Only modules a `"use client"` entry
   * can reach eager load are a cost to the learner.
   */
  it("never evaluates the content contracts in a client graph", () => {
    const graph = clientGraph();
    assert.ok(graph.size > 80, `the walk found ${graph.size} modules; it is not following imports`);

    const offenders = [...graph]
      .filter((file) => !file.endsWith(".test.ts"))
      .filter((file) => evaluatesContracts(readFileSync(join(ROOT, file), "utf8")))
      .sort();

    assert.deepEqual(
      offenders,
      [],
      "These modules are loaded by the browser and import a value from @/content/schema, which evaluates every zod contract. Import band constants from @/content/bands; type imports are erased and stay fine:\n" +
        offenders.join("\n"),
    );
  });

  it("fails on a planted runtime schema import, so the scan can do its job", () => {
    assert.equal(
      evaluatesContracts('import { HSK_BANDS } from "@/content/schema";\nexport const b = HSK_BANDS;'),
      true,
    );
    assert.equal(
      evaluatesContracts('import type { HskBand } from "@/content/schema";\nexport type B = HskBand;'),
      false,
    );
    assert.equal(
      evaluatesContracts(
        'import {\n  type HskBand,\n  type Word,\n} from "@/content/schema";\nexport type X = Word;',
      ),
      false,
    );
    assert.equal(
      evaluatesContracts('// import { HSK_BANDS } from "@/content/schema";\nexport const b = 1;'),
      false,
      "a commented-out import is prose, not a cost",
    );
  });

  /**
   * Animation is 48 kB gzipped of `framer-motion`, and it used to load with
   * every unit page for a stroke fade and a panel slide. `LazyMotion` keeps the
   * wiring (~10 kB) in the first load and fetches the features after paint —
   * but only if every animated component uses `m.` instead of `motion.`, and
   * only if the provider sits above them.
   *
   * The provider is deliberately *not* in the group layout. `/today`, `/read`
   * and the drills do not animate, and putting it there charged all sixty
   * learner routes 12 kB to save four.
   */
  it("keeps the animation library behind one lazy boundary", () => {
    const files = [...sourceFiles("app"), ...sourceFiles("components")].filter(
      (file) => !file.endsWith(".test.ts"),
    );
    const source = (file: string) => withoutComments(readFileSync(join(ROOT, file), "utf8"));

    const eager = files.filter((file) =>
      /import\s*\{[^}]*\bmotion\b[^}]*\}\s*from\s*["']framer-motion["']/.test(source(file)),
    );
    assert.deepEqual(eager, [], "import `m`, not `motion`: the eager factory defeats LazyMotion");

    const dotted = files.filter((file) =>
      /\bmotion\.(?:div|span|section|article|button|ul|ol|li|p|svg|path|circle|g|aside|header|main)\b/.test(
        source(file),
      ),
    );
    assert.deepEqual(dotted, [], "these render `motion.*`, which loads the full feature set");

    const provider = source("components/motion/motion-provider.tsx");
    assert.match(provider, /LazyMotion/, "the provider must be the lazy wrapper");
    assert.match(provider, /import\("framer-motion"\)/, "the feature set must be a separate chunk");
    assert.match(provider, /features=\{loadFeatures\}/);
    assert.match(provider, /\bstrict\b/, "strict is what keeps `motion.` from creeping back");

    const layout = source("app/(app)/layout.tsx");
    assert.doesNotMatch(
      layout,
      /MotionProvider/,
      "the provider belongs to the pages that animate, not to every learner route",
    );

    const animated = [
      { file: "app/(app)/hsk/unit/[unitId]/page.tsx", why: "HanziStage and the audio player" },
      { file: "app/(app)/learn/page.tsx", why: "the practice arena and the achievement toast" },
      { file: "app/(app)/write/page.tsx", why: "the writing canvas" },
      { file: "app/(app)/dashboard/page.tsx", why: "the progress ring and the path visualiser" },
    ];
    for (const { file, why } of animated) {
      assert.match(
        source(file),
        /<MotionProvider>/,
        `${file} renders ${why}; without the provider every \`m.\` inside it renders without animating`,
      );
    }
  });
});
