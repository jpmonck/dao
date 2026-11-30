import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const ROOT = new URL("../../", import.meta.url);

/**
 * The speaking loop is the only surface that can pass speaking.survival, and it
 * has no nav entry: the bar is full at seventeen destinations. It is reachable
 * from the daily session, and from the two places a learner looks when they
 * want to be listened to — the tutor roster and the conversation page. A static
 * assertion is enough here: it catches the link being removed by a refactor,
 * which is the failure that would quietly make the milestone unreachable again.
 */
const LINKS_TO_LOOP: Array<[path: string, why: string]> = [
  ["app/tutors/page.tsx", "the tutor roster is in the nav; speaking practice must be visible there"],
  ["app/conversation/page.tsx", "the conversation page is where a learner looks for a dialogue"],
];

for (const [path, why] of LINKS_TO_LOOP) {
  test(`${path} links to the speaking loop`, () => {
    const source = readFileSync(new URL(path, ROOT), "utf8");
    assert.ok(source.includes('href="/speaking"'), `${path} no longer links to /speaking (${why})`);
  });
}

test("the speaking route still mounts the loop", () => {
  const source = readFileSync(new URL("app/speaking/page.tsx", ROOT), "utf8");
  assert.ok(source.includes("SpeakingLoop"), "app/speaking/page.tsx no longer renders the loop");
});

/**
 * The scorecard at the end of a speaking loop used to send the learner to
 * /atlas, which is a static reference page: it renders the graph, the corpus
 * math and the trails, but no personal standing, and it never runs the
 * evidence sync. Standing lives in AtlasStanding on /progress, and /progress
 * serves it to anonymous learners rather than redirecting them.
 */
test("the speaking scorecard links to the page that shows standing", () => {
  const loop = readFileSync(new URL("app/speaking/SpeakingLoop.tsx", ROOT), "utf8");
  assert.ok(
    /href="\/progress(?:#[a-z0-9-]+)?"/.test(loop),
    "the scorecard no longer links to /progress, which renders AtlasStanding and runs the evidence sync",
  );

  const progress = readFileSync(new URL("app/progress/page.tsx", ROOT), "utf8");
  assert.ok(progress.includes("LocalProgress"), "app/progress no longer renders LocalProgress signed out");
  assert.ok(!progress.includes("redirect("), "app/progress must not redirect anonymous learners");
});

/**
 * The first paint on /today is rendered by a server in an unknown timezone.
 * The learner's calendar date is local state, read on mount in the browser;
 * a `useState` initialiser that calls `localDate(new Date())` runs on the
 * server too, so it would bake the server's date into state (and into markup,
 * if the mount gate ever moved). A static assertion is the cheap guard: the
 * failure is a two-line edit, not behaviour a test can observe from Node.
 */
test("today-view reads the local date on mount, not in a state initialiser", () => {
  const source = readFileSync(new URL("components/study/today-view.tsx", ROOT), "utf8");
  assert.ok(
    !source.includes("useState<string>(() => localDate(new Date()))"),
    "components/study/today-view.tsx computes the local date in a useState initialiser again; the server runs that in its own timezone",
  );
  assert.ok(
    source.includes("useState<string | null>(null)"),
    "today must start null so the server render does not claim to know the learner's date",
  );
  assert.ok(
    source.includes("setToday(day)"),
    "the mount effect must still read the learner's date",
  );
});

/**
 * The character count is passed from the server and rendered again during
 * hydration. `toLocaleString()` with no locale reads Node's locale on one side
 * and the browser's on the other, so a German learner would hydrate `10,785`
 * against `10.785`. The count is English copy; pin the locale.
 */
test("the character count is formatted with an explicit locale, not the runtime's", () => {
  const source = readFileSync(new URL("components/characters/CharacterBrowser.tsx", ROOT), "utf8");
  assert.ok(
    !/\.toLocaleString\(\s*\)/.test(source),
    "components/characters/CharacterBrowser.tsx calls toLocaleString() with no locale; the server and the browser would format the count differently and fail hydration",
  );
  assert.ok(
    source.includes('new Intl.NumberFormat("en-US")'),
    "the character count must use the app's explicit en-US number format",
  );
});

/**
 * The seeded greeting used to carry `timestamp: new Date()` inside its
 * `useState` initialiser, which the server runs too, and was then rendered
 * through an implicit-locale `toLocaleTimeString()`. Both values differ across
 * hydration. The greeting now carries no timestamp at all; real turns are
 * stamped when they arrive, in the browser only.
 */
test("the conversation greeting is not stamped with a render-time clock", () => {
  const source = readFileSync(new URL("components/conversation-interface.tsx", ROOT), "utf8");
  const seedStart = source.indexOf("useState<Message[]>([");
  assert.ok(seedStart >= 0, "components/conversation-interface.tsx no longer seeds its greeting in useState");
  const seed = source.slice(seedStart, source.indexOf("]);", seedStart));
  assert.ok(
    !seed.includes("new Date()"),
    "the greeting is stamped with new Date() in its useState initialiser; that runs on the server too, so the clock differs across hydration",
  );
  assert.ok(
    !seed.includes("timestamp:"),
    "the greeting must not seed a timestamp: it is written at render time, not at a moment the server and the browser agree on",
  );
  assert.ok(
    /new Intl\.DateTimeFormat\("en-US"/.test(source),
    "message timestamps must be formatted with an explicit locale, not the browser's",
  );
});

/**
 * The English UI formats its dates and numbers one way. `toLocaleDateString()`
 * with no argument reads the runtime's default, which is `en-US` on Vercel and
 * whatever the machine happens to be everywhere else — so a server component
 * can serialise `30.11.2026` while its neighbour says `30 Nov 2026`. The fix is
 * one argument, so the guard is one scan: every call must name a locale, and
 * `undefined` is the runtime default wearing a hat. Doc-comment lines are
 * skipped: prose that mentions a call is not a call.
 */
test("every toLocale* call names a locale", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const files: string[] = [];

  function walk(dir: string): void {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
    }
  }

  walk("app");
  walk("components");

  const CALL = /\.(?:toLocaleDateString|toLocaleString|toLocaleTimeString)\(/g;
  const problems: string[] = [];

  for (const path of files.sort()) {
    const source = readFileSync(join(root, path), "utf8");
    const lines = source.split("\n");

    for (const match of source.matchAll(CALL)) {
      const at = match.index ?? 0;
      const line = source.slice(0, at).split("\n").length;
      if (/^\s*(\*|\/\/)/.test(lines[line - 1] ?? "")) continue;

      const argument = source.slice(at + match[0].length).replace(/^\s+/, "");
      if (argument.startsWith(")")) {
        problems.push(`${path}:${line} calls ${match[0].slice(1, -1)}() with no locale`);
      } else if (/^undefined\b/.test(argument)) {
        problems.push(
          `${path}:${line} passes undefined as the locale, which is the runtime default again`,
        );
      }
    }
  }

  assert.deepEqual(problems, [], problems.join("\n"));
});
