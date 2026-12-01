import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url).pathname;

/**
 * The server and the browser must render the same string on the first pass.
 *
 * `useState` initialisers run during server rendering *and* on the client, so a
 * browser-only read there is a disagreement by construction: the server has no
 * `localStorage` and no user's clock, the client does. React then throws the
 * server markup away (error #418) and, on /tutors/[id]/session, the tutor's
 * opening line visibly changed from "no tone misses logged yet" to the real
 * history a moment after paint.
 *
 * The repo convention (`components/study/today-view.tsx`) is: start `null`,
 * read the browser in a mount effect, gate the render. This scan enforces it
 * for the browser-only globals rather than relying on review.
 */
const FORBIDDEN = [
  ["localStorage", "storage is a browser-only global"],
  ["sessionStorage", "storage is a browser-only global"],
  ["window.", "the window object is browser-only"],
  ["matchMedia", "media queries read the client's settings"],
  ["Date.now(", "the clock is the runtime's, not the learner's (or the server's)"],
  ["new Date()", "the clock is the runtime's, not the learner's (or the server's)"],
  ["loadMemory(", "reads the local attempt log, which only exists in the browser"],
];

/** Extract the balanced parenthesis group starting at `open` in `source`. */
function balanced(source: string, open: number): string {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return source.slice(open + 1, i);
    }
  }
  return source.slice(open + 1);
}

function componentFiles(directory: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) out.push(...componentFiles(path));
    else if (entry.endsWith(".tsx")) out.push(path);
  }
  return out;
}

const INITIALISER = /useState(?:<[^\n]*?>)?\(\s*(?:\(\s*\)\s*=>|function\s*\(\s*\))/g;

test("no component reads a browser-only value in a useState initialiser", () => {
  const offenders: string[] = [];

  for (const path of componentFiles(join(ROOT, "components"))) {
    const source = readFileSync(path, "utf8");
    for (const match of source.matchAll(INITIALISER)) {
      const body = balanced(source, match.index + source.slice(match.index).indexOf("("));
      for (const [needle, why] of FORBIDDEN) {
        if (body.includes(needle)) {
          offenders.push(`${relative(ROOT, path)}: useState initialiser uses ${needle} (${why})`);
        }
      }
    }
  }

  assert.deepEqual(offenders, [], `browser-only state in a render-path initialiser:\n${offenders.join("\n")}`);
});

test("the tutor session composes after mount, not in the initialiser", () => {
  const source = readFileSync(join(ROOT, "components/tutors/TutorSessionChat.tsx"), "utf8");
  assert.ok(
    /useEffect\(\s*\(\)\s*=>\s*\{\s*setSession\(composeSession\(loadMemory/.test(source),
    "TutorSessionChat reads the local attempt log in an effect after mount; doing it in useState makes the server and client disagree (#418)",
  );
});
