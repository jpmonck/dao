import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

import {
  FAILURE_COPY,
  LESSON_ATTEMPT_NOT_SAVED,
  LESSON_NOT_SAVED,
  describeFailure,
  isUnreachableError,
  type FailureSurface,
} from "../../lib/net/transport";
import {
  LOCAL_LESSONS_KEY,
  markLessonAttempt,
  markLessonComplete,
  readLocalLesson,
} from "../../lib/lessons/local-progress";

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
  ["app/(app)/tutors/page.tsx", "the tutor roster is in the nav; speaking practice must be visible there"],
  ["app/(app)/conversation/page.tsx", "the conversation page is where a learner looks for a dialogue"],
];

for (const [path, why] of LINKS_TO_LOOP) {
  test(`${path} links to the speaking loop`, () => {
    const source = readFileSync(new URL(path, ROOT), "utf8");
    assert.ok(source.includes('href="/speaking"'), `${path} no longer links to /speaking (${why})`);
  });
}

test("the speaking route still mounts the loop", () => {
  const source = readFileSync(new URL("app/(app)/speaking/page.tsx", ROOT), "utf8");
  assert.ok(source.includes("SpeakingLoop"), "app/(app)/speaking/page.tsx no longer renders the loop");
});

/**
 * The scorecard at the end of a speaking loop used to send the learner to
 * /atlas, which is a static reference page: it renders the graph, the corpus
 * math and the trails, but no personal standing, and it never runs the
 * evidence sync. Standing lives in AtlasStanding on /progress, and /progress
 * serves it to anonymous learners rather than redirecting them.
 */
test("the speaking scorecard links to the page that shows standing", () => {
  const loop = readFileSync(new URL("app/(app)/speaking/SpeakingLoop.tsx", ROOT), "utf8");
  assert.ok(
    /href="\/progress(?:#[a-z0-9-]+)?"/.test(loop),
    "the scorecard no longer links to /progress, which renders AtlasStanding and runs the evidence sync",
  );

  const progress = readFileSync(new URL("app/(app)/progress/page.tsx", ROOT), "utf8");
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
/**
 * The features page once showed "Retention Rate 87%" and "Items Due Today 12"
 * beside an SM-2 paragraph. Both numbers were invented. A metric on a public
 * page must be read from the learner's own store or not rendered at all.
 */
test("the features page does not hardcode a metric it never measured", () => {
  const page = readFileSync(new URL("app/(app)/features/page.tsx", ROOT), "utf8");
  for (const invented of ["87%", "Items Due Today", "Retention Rate", "SM-2 algorithm"]) {
    assert.ok(
      !page.includes(invented),
      `app/features/page.tsx still carries the invented claim "${invented}"`,
    );
  }
  assert.ok(
    page.includes("readLocalReviewCards"),
    "the review numbers must come from dao.review.v1 through lib/review/local.ts",
  );
  assert.ok(
    page.includes("Intl.RelativeTimeFormat"),
    "the next-due phrase must name its locale instead of reading the runtime's",
  );
});

test("the features body is an accessible tablist", () => {
  const page = readFileSync(new URL("app/(app)/features/page.tsx", ROOT), "utf8");
  const required = [
    'role="tablist"',
    'role="tab"',
    "aria-selected={selected}",
    "aria-controls={`features-panel-${id}`}",
    'role="tabpanel"',
    'aria-labelledby="features-tab-',
    "tabIndex={selected ? 0 : -1}",
    "ArrowRight",
    "ArrowLeft",
    "'Home'",
    "'End'",
  ];
  for (const marker of required) {
    assert.ok(page.includes(marker), `app/features/page.tsx is missing ${marker}`);
  }
  assert.ok(
    !page.includes("as any"),
    "the tab id is a union; an `as any` cast hides a typo that the tablist cannot recover from",
  );
});

/**
 * `VoiceToneAnalysis` used to answer every recording with the same object:
 * toneAccuracy 85, pronunciationScore 78, a made-up contour and canned praise.
 * The page now measures the learner's own pitch contour in the browser and
 * asks the real route for the segmental scores.
 */
test("the voice panel never invents a tone score", () => {
  const file = readFileSync(new URL("components/voice/VoiceToneAnalysis.tsx", ROOT), "utf8");
  assert.ok(!file.includes("mockAnalysis"), "the hardcoded-analysis object is back");
  assert.ok(!/toneAccuracy:\s*\d+/.test(file), "a literal toneAccuracy is back");
  assert.ok(!/pronunciationScore:\s*\d+/.test(file), "a literal pronunciationScore is back");
  assert.ok(
    file.includes("/api/pronunciation/analyze"),
    "the real server scorer must still be referenced",
  );
  assert.ok(
    file.includes("extractPitchContour") && file.includes("scoreTone"),
    "the on-device path must measure a real contour, not return canned values",
  );
});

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

/**
 * No transport string may reach JSX.
 *
 * The auth outage taught this: a rejected `fetch` arrives as WebKit's
 * "Load failed" or Chromium's "Failed to fetch", and printing it tells the
 * learner nothing true. The four study-path surfaces that did this were fixed
 * with `describeFailure`, but the same two-line mistake will be made again, so
 * the rule is a source scan rather than a review note.
 *
 * A call to any `set*Error(...)` is a violation when its argument reaches for
 * a raw `.message` (or `?.message`, or `["message"]`). The allow-list is
 * explicit and exact: the auth pages pass the output of `describeAuthFailure`,
 * which has already replaced transport words with a learner-facing sentence.
 * An entry that stops matching its call fails the honesty test below, so the
 * allow-list cannot outlive its reason.
 */
const ALLOWED_RAW_MESSAGE_SETTERS: Array<{
  file: string;
  argument: string;
  reason: string;
}> = [
  {
    file: "app/auth/login/page.tsx",
    argument: "failure.message",
    reason:
      "describeAuthFailure has already classified the failure; its message is learner-facing copy, never the transport's words",
  },
  {
    file: "app/auth/reset-password/page.tsx",
    argument: "classified.message",
    reason:
      "describeAuthFailure has already classified the failure; its message is learner-facing copy, never the transport's words. The variable is named `classified` because `failure` is the caught error in this handler",
  },
  {
    file: "app/auth/reset-password/confirm/page.tsx",
    argument: "classified.message",
    reason:
      "describeAuthFailure has already classified the failure; its message is learner-facing copy, never the transport's words. The variable is named `classified` because `failure` is the caught error in this handler",
  },
  {
    file: "app/auth/sign-up/page.tsx",
    argument: "failure.message",
    reason:
      "describeAuthFailure has already classified the failure; its message is learner-facing copy, never the transport's words",
  },
  {
    file: "app/auth/sign-up-success/page.tsx",
    argument: "failure.message",
    reason:
      "describeAuthFailure has already classified the resend failure; its message is learner-facing copy, never the transport's words",
  },
];

/** Strip comments so prose about a call is not scanned as the call itself. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** The text between the `(` at `open` and its matching `)`. */
function callArguments(source: string, open: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let index = open; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === "\\") {
        index += 1;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      continue;
    }
    if (character === "(") depth += 1;
    else if (character === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  return source.slice(open + 1);
}

function rawMessageSetters(path: string, source: string): string[] {
  const clean = withoutComments(source);
  const problems: string[] = [];
  const SETTER = /\bset[A-Za-z]*Error\s*\(/g;

  for (const match of clean.matchAll(SETTER)) {
    const start = match.index ?? 0;
    const open = start + match[0].length - 1;
    const argument = callArguments(clean, open).trim();
    if (!/\??\.\s*message\b|\[\s*["']message["']\s*\]/.test(argument)) continue;
    if (ALLOWED_RAW_MESSAGE_SETTERS.some((entry) => entry.file === path && entry.argument === argument)) {
      continue;
    }
    const line = clean.slice(0, start).split("\n").length;
    problems.push(`${path}:${line} ${match[0].trim()}${argument.slice(0, 80)}`);
  }
  return problems;
}

function learnerFacingFiles(): string[] {
  const root = new URL("../../", import.meta.url).pathname;
  const files: string[] = [];

  function walk(dir: string): void {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
        files.push(path);
      }
    }
  }

  walk("app");
  walk("components");
  return files.sort();
}

test("never feeds a raw caught message to an error setter", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const problems = learnerFacingFiles().flatMap((file) =>
    rawMessageSetters(file, readFileSync(join(root, file), "utf8")),
  );
  assert.deepEqual(
    problems,
    [],
    "A caught error's own message is a transport string on a bad network. Run it through describeFailure (or describeAuthFailure) and render the classified sentence:\n" +
      problems.join("\n"),
  );
});

test("the raw-message scan fails on a planted bad pattern, so it can do its job", () => {
  const planted = `
    "use client";
    export function Bad() {
      const [error, setError] = useState<string | null>(null);
      try {
        await fetch("/api/whatever");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to fetch");
      }
      return error;
    }
  `;
  const problems = rawMessageSetters("components/__planted__.tsx", planted);
  assert.equal(problems.length, 1, "the scan must catch a raw err.message fed to setError");
  assert.match(problems[0]!, /\.message/);
});

test("the raw-message scan accepts a classified sentence", () => {
  const safe = `
    try {
      await fetch("/api/whatever");
    } catch (cause) {
      setError(describeFailure("exam-marking", cause));
    }
  `;
  assert.deepEqual(rawMessageSetters("components/__safe__.tsx", safe), []);
});

test("keeps the raw-message allow-list honest", () => {
  const root = new URL("../../", import.meta.url).pathname;
  for (const entry of ALLOWED_RAW_MESSAGE_SETTERS) {
    const source = readFileSync(join(root, entry.file), "utf8");
    assert.ok(
      source.includes(`setError(${entry.argument})`),
      `${entry.file} no longer calls setError(${entry.argument}); delete the stale allow-list entry (${entry.reason})`,
    );
  }
});

/**
 * The four study-path surfaces (and two siblings the scan found) must render a
 * classified sentence, keep their retry, and never mention an account on public
 * content. These are static because the copy constants are the shipped strings.
 */
const SURFACES: Array<[FailureSurface, RegExp]> = [
  ["lesson-sync", /saved in this browser/i],
  ["lesson-attempt", /saved in this browser/i],
  ["exam-marking", /answers are kept in this browser/i],
  ["character-search", /didn't load/i],
  ["listening-set", /still here/i],
  ["tone-set", /still here/i],
  ["placement-set", /still here/i],
];

test("every failure surface has one honest sentence for each cause", () => {
  for (const [surface, shape] of SURFACES) {
    const copy = FAILURE_COPY[surface];
    for (const [label, message] of Object.entries(copy)) {
      assert.match(message, shape, `${surface}.${label} no longer states what is true`);
      assert.doesNotMatch(
        message,
        /load failed|failed to fetch|fetch failed|network ?error|econnrefused|econnreset|etimedout|enotfound/i,
        `${surface}.${label} contains a transport string`,
      );
      assert.doesNotMatch(
        message,
        /\b(?:paywall|premium|pricing|free trial)\b|\bupgrade (?:to|now|your|today)\b/i,
        `${surface}.${label} contains sales copy`,
      );
      assert.doesNotMatch(
        message,
        /\bsign in to (?:continue|unlock|access|start|view)\b/i,
        `${surface}.${label} gates content behind sign-in`,
      );
      assert.doesNotMatch(
        message,
        /\b(?:progress|work|answers?) (?:was|were|is|are) lost\b/i,
        `${surface}.${label} claims work was lost`,
      );
    }
  }
});

test("a transport failure and an answered failure get different copy", () => {
  for (const [surface] of SURFACES) {
    assert.equal(
      describeFailure(surface, new TypeError("Failed to fetch")),
      FAILURE_COPY[surface].unreachable,
    );
    assert.equal(describeFailure(surface, null), FAILURE_COPY[surface].answered);
    assert.equal(
      describeFailure(surface, Object.assign(new Error("Internal server error"), { status: 500 })),
      FAILURE_COPY[surface].answered,
    );
  }
  assert.equal(isUnreachableError(new TypeError("Load failed")), true);
  assert.equal(isUnreachableError(Object.assign(new Error("bad"), { status: 400 })), false);
});

test("the study surfaces classify failures instead of printing them", () => {
  const expected: Array<[string, string]> = [
    ["components/lesson-content.tsx", 'describeFailure("lesson-sync"'],
    ["components/exam/ExamRunner.tsx", "describeFailure('exam-marking'"],
    ["components/characters/CharacterBrowser.tsx", 'describeFailure("character-search"'],
    ["components/drills/ListeningDrill.tsx", 'describeFailure("listening-set"'],
    ["components/drills/TonePairDrill.tsx", 'describeFailure("tone-set"'],
    ["components/placement/PlacementTest.tsx", 'describeFailure("placement-set"'],
  ];
  for (const [file, marker] of expected) {
    const source = readFileSync(new URL(file, ROOT), "utf8");
    assert.ok(source.includes(marker), `${file} must classify a request failure with ${marker}`);
    assert.ok(source.includes("{error}"), `${file} must still render the classified sentence`);
  }
});

test("public study content never makes a failed search about an account", () => {
  for (const surface of ["character-search", "listening-set", "tone-set", "placement-set"] as const) {
    for (const message of Object.values(FAILURE_COPY[surface])) {
      assert.doesNotMatch(
        message,
        /\baccount\b|\bsign(?:ed)? in\b/i,
        `${surface} is public content; its failure copy must not be account-flavoured`,
      );
    }
  }
});

/**
 * The local-first claim in the lesson copy is only true if the completion is
 * actually written to `dao.*` before the account call and survives a reload.
 */
function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed));
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.get(key) ?? null;
    },
    key(index: number) {
      return [...data.keys()][index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, String(value));
    },
  } as Storage;
}

test("lesson completion is saved in this browser before it syncs", () => {
  const storage = memoryStorage();
  assert.equal(readLocalLesson("lesson-abc", storage), null);

  const write = markLessonComplete("lesson-abc", new Date("2026-11-30T10:00:00.000Z"), storage);
  assert.equal(write.saved, true);
  assert.equal(write.lesson?.completed, true);
  assert.equal(write.lesson?.attempts, 1);
  assert.ok(storage.getItem(LOCAL_LESSONS_KEY)?.includes("lesson-abc"));

  // A reload reads the same device record even if the account write failed.
  assert.equal(readLocalLesson("lesson-abc", storage)?.completed, true);

  // Practice Again is an attempt, not a second first completion.
  const attempt = markLessonAttempt("lesson-abc", new Date("2026-11-30T10:05:00.000Z"), storage);
  assert.equal(attempt.saved, true);
  assert.equal(attempt.lesson?.attempts, 2);
  assert.equal(attempt.lesson?.completed, true);

  // Repeating completion after a failed sync keeps the count where it is.
  const again = markLessonComplete("lesson-abc", new Date("2026-11-30T10:06:00.000Z"), storage);
  assert.equal(again.lesson?.attempts, 2);
});

test("a blocked lesson store fails closed, so the copy never claims a save", () => {
  const blocked = {
    ...memoryStorage(),
    setItem() {
      throw new Error("QuotaExceededError");
    },
  } as Storage;
  const write = markLessonComplete("lesson-abc", new Date(), blocked);
  assert.equal(write.saved, false);
  assert.equal(readLocalLesson("lesson-abc", blocked), null);
});

test("the lesson component writes locally before it calls Supabase", () => {
  const source = readFileSync(new URL("components/lesson-content.tsx", ROOT), "utf8");
  const localWrite = source.indexOf("markLessonComplete(lessonId)");
  const accountWrite = source.indexOf('.from("user_progress")');
  assert.ok(localWrite >= 0, "the completion must be recorded locally");
  assert.ok(accountWrite >= 0, "the account sync must still exist");
  assert.ok(
    localWrite < accountWrite,
    "the local record must be written first; the account row is only the cross-device copy",
  );
  assert.ok(source.includes("LESSON_NOT_SAVED"));
  assert.ok(source.includes("LESSON_ATTEMPT_NOT_SAVED"));
  for (const message of [LESSON_NOT_SAVED, LESSON_ATTEMPT_NOT_SAVED]) {
    assert.doesNotMatch(message, /load failed|failed to fetch|sign in to (?:continue|unlock)/i);
  }
});

/**
 * Emoji were scaffold furniture: a thumb, a fire, a target over every empty
 * state. Next to an ink-and-paper UI they read as costume jewellery, and they
 * render differently on every OS. The design decision is lucide, which the app
 * already uses in every other control, so the rule is a source scan.
 *
 * The scan reads shipped source, not prose: comments are stripped (a doc block
 * may name a glyph while explaining why it is gone), strings and JSX text are
 * not. `\p{Extended_Pictographic}` is Unicode's own definition of "drawn as a
 * picture"; ✓, ✗, →, ← and — are not in it, so functional marks pass with no
 * exception. © is property-tagged but is a legal mark, so the scan starts at
 * U+2190 (arrows) rather than at the copyright sign.
 */
const EMOJI_ALLOWLIST: Array<{ file: string; glyph: string; reason: string }> = [];

const PICTOGRAPH = /\p{Extended_Pictographic}/gu;

/** Blank out comments without moving a single character, so lines stay honest. */
function stripComments(source: string): string {
  const out = source.split("");
  let index = 0;
  let quote: string | null = null;

  while (index < source.length) {
    const character = source[index];
    if (quote) {
      if (character === "\\") {
        index += 2;
        continue;
      }
      if (character === quote) quote = null;
      index += 1;
      continue;
    }
    if (character === '"' || character === "'" || character === "`") {
      quote = character;
      index += 1;
      continue;
    }
    if (character === "/" && source[index + 1] === "/") {
      while (index < source.length && source[index] !== "\n") {
        out[index] = " ";
        index += 1;
      }
      continue;
    }
    if (character === "/" && source[index + 1] === "*") {
      const close = source.indexOf("*/", index + 2);
      const stop = close < 0 ? source.length : close + 2;
      for (let cursor = index; cursor < stop; cursor += 1) {
        if (source[cursor] !== "\n") out[cursor] = " ";
      }
      index = stop;
      continue;
    }
    index += 1;
  }

  return out.join("");
}

function pictographs(source: string): Array<{ line: number; glyph: string }> {
  const clean = stripComments(source);
  const found: Array<{ line: number; glyph: string }> = [];
  for (const match of clean.matchAll(PICTOGRAPH)) {
    const glyph = match[0];
    // © is Extended_Pictographic in Unicode's data but a legal mark, not a
    // picture. Everything below the arrow block is typography.
    if ((glyph.codePointAt(0) ?? 0) < 0x2190) continue;
    const line = clean.slice(0, match.index ?? 0).split("\n").length;
    found.push({ line, glyph });
  }
  return found;
}

test("no pictographic emoji renders in a learner-facing surface", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const problems: string[] = [];

  for (const file of learnerFacingFiles()) {
    for (const { line, glyph } of pictographs(readFileSync(join(root, file), "utf8"))) {
      const allowed = EMOJI_ALLOWLIST.some(
        (entry) => entry.file === file && entry.glyph === glyph,
      );
      if (allowed) continue;
      problems.push(`${file}:${line} renders ${glyph}`);
    }
  }

  assert.deepEqual(
    problems,
    [],
    "Emoji are scaffolding, not design. Replace the glyph with a lucide icon (aria-hidden when decorative, labelled when it names a control), or delete it and let the heading work:\n" +
      problems.join("\n"),
  );
});

test("the emoji scan fails on a planted glyph and passes on a lucide icon", () => {
  const planted = `
    export function Bad() {
      return <p>Great job 🎉</p>;
    }
  `;
  assert.equal(pictographs(planted).length, 1, "the scan must catch a glyph in JSX text");

  const plantedString = `const feedback = "Story Saved 🎊";`;
  assert.equal(pictographs(plantedString).length, 1, "the scan must catch a glyph in a string");

  const safe = `
    import { Check } from "lucide-react";
    export function Good() {
      return <Check aria-hidden="true" />;
    }
  `;
  assert.deepEqual(pictographs(safe), [], "a lucide icon is the replacement, not a glyph");

  const marks = `export const line = "✓ correct · ✗ wrong → next ← back — dash";`;
  assert.deepEqual(
    pictographs(marks),
    [],
    "functional marks and typography are not pictographs and must not need an exception",
  );

  const commented = `
    // 🎉 the old scaffold put a party popper here
    /* 🎯 and a target over every empty state */
    export const heading = "Select a radical";
  `;
  assert.deepEqual(pictographs(commented), [], "prose about a removed glyph is not a glyph");
});

test("keeps the emoji allow-list honest", () => {
  const root = new URL("../../", import.meta.url).pathname;
  for (const entry of EMOJI_ALLOWLIST) {
    const source = readFileSync(join(root, entry.file), "utf8");
    assert.ok(
      pictographs(source).some(({ glyph }) => glyph === entry.glyph),
      `${entry.file} no longer renders ${entry.glyph}; delete the stale allow-list entry (${entry.reason})`,
    );
  }
});

/**
 * The icon field is a component reference, not a string. A string is how the
 * emoji list came back the first time; the type is the cheap assertion.
 */
test("achievement and tutor icons are typed component references", () => {
  const declarations = [
    "components/game/AchievementSystem.tsx",
    "components/ai-tutor/TutorPersonalitySystem.tsx",
  ];
  for (const file of declarations) {
    const source = readFileSync(new URL(file, ROOT), "utf8");
    assert.match(
      source,
      /icon:\s*LucideIcon/,
      `${file} must type its icon field as a lucide component`,
    );
  }

  const assignments = [...declarations];
  for (const file of assignments) {
    const source = readFileSync(new URL(file, ROOT), "utf8");
    assert.doesNotMatch(
      source,
      /icon:\s*['"`]/,
      `${file} still assigns a string to an icon field`,
    );
  }
});

/**
 * Navigation belongs to the shell, not to whoever wrote the page.
 *
 * It used to be a literal import in each page: thirty-four pages rendered
 * `<MainNav />` and twenty-six learner routes did not, so /hsk silently shipped
 * without the bar the owner navigates by. Rendering it per page meant the bar
 * was a thing each page had to remember, and a page that forgot it was a page a
 * learner could not leave.
 *
 * It now lives once, in `app/(app)/layout.tsx`. A route group does not change
 * the URL, so every learner surface still answers on the same address; the bar
 * is simply a property of the group instead of a habit of its pages.
 *
 * Two things are checked, because they are the two ways this breaks:
 *
 * 1. A learner page outside the group ships without a bar. The scan walks
 *    `page.tsx` files under `app/` rather than listing them, because a
 *    hardcoded list stops being true the moment somebody adds a page.
 * 2. A page *inside* the group renders its own `<MainNav />` as well, and the
 *    learner sees two bars. This was the state of all fifty-eight pages when
 *    the group was introduced, so it is not a hypothetical.
 *
 * The exemptions are the routes whose chrome is deliberately different. Every
 * one has a reason, and the honesty test below asserts the reason is still
 * true, so an exception cannot outlive the fact that justified it.
 */
const APP_GROUP = "app/(app)/";

const NAV_EXEMPT_PAGES: Array<{ page: string; reason: string }> = [
  {
    page: "app/page.tsx",
    reason:
      "the landing page owns its own <nav>; a second bar would double the chrome",
  },
];

const NAV_EXEMPT_PREFIXES: Array<{ prefix: string; reason: string }> = [
  {
    prefix: "app/auth/",
    reason:
      "login, sign-up and the auth callbacks are a deliberate focus mode: no chrome, and no <main>",
  },
];

interface AppPage {
  path: string;
  source: string;
}

/** Is this page inside the group whose layout renders the bar? */
function inAppGroup(page: AppPage): boolean {
  return page.path.startsWith(APP_GROUP);
}

/** Is this page allowed to live outside the group and render no bar? */
function exempt(page: AppPage): boolean {
  if (NAV_EXEMPT_PAGES.some((entry) => entry.page === page.path)) return true;
  return NAV_EXEMPT_PREFIXES.some((entry) => page.path.startsWith(entry.prefix));
}

/**
 * Pages that would reach a learner with no navigation at all: outside the
 * group, and not exempt.
 */
function missingNav(pages: AppPage[]): string[] {
  return pages
    .filter((page) => !inAppGroup(page) && !exempt(page))
    .map((page) => page.path);
}

/**
 * Pages that would render the bar twice: inside the group, where the layout
 * already renders it, yet still carrying their own.
 *
 * The check is the rendered element, not the import, and comments are stripped
 * first: a page that merely mentions `MainNav` in a comment is clean.
 */
function duplicateNav(pages: AppPage[]): string[] {
  return pages
    .filter((page) => inAppGroup(page) && withoutComments(page.source).includes("<MainNav"))
    .map((page) => page.path);
}

/** Every `page.tsx` under `app/` with its source, walked from disk. */
function appPages(root: string): AppPage[] {
  const pages: AppPage[] = [];

  function walk(dir: string): void {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "page.tsx") {
        pages.push({
          path,
          source: readFileSync(join(root, path), "utf8"),
        });
      }
    }
  }

  walk("app");
  return pages.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

test("every learner page gets the shared navigation from its layout", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const pages = appPages(root);
  assert.ok(pages.length > 50, `the scan found only ${pages.length} pages; it is not walking app/`);

  const problems = missingNav(pages);
  assert.deepEqual(
    problems,
    [],
    "These pages render without <MainNav />, so the app loses its navigation when a learner lands on them. Move the route into app/(app)/ so app/(app)/layout.tsx renders the bar, or add an entry to NAV_EXEMPT_PAGES with a reason:\n" +
      problems.join("\n"),
  );
});

test("the group layout is what renders the bar", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const layout = readFileSync(join(root, APP_GROUP, "layout.tsx"), "utf8");
  assert.ok(
    layout.includes("<MainNav"),
    "app/(app)/layout.tsx no longer renders <MainNav />, so every learner page under it loses the bar",
  );
  assert.ok(
    layout.includes('from "@/components/layout/main-nav"'),
    "app/(app)/layout.tsx must import MainNav from @/components/layout/main-nav",
  );
});

test("no page renders the bar a second time", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const problems = duplicateNav(appPages(root));
  assert.deepEqual(
    problems,
    [],
    "These pages are inside app/(app)/, whose layout already renders <MainNav />, and render a second one. Delete the import and the element from the page:\n" +
      problems.join("\n"),
  );
});

/**
 * The page scan above cannot see a component that renders the bar itself.
 *
 * `components/progress/LocalProgress.tsx` did exactly that: /progress mounted
 * the layout's bar and then LocalProgress's own, so the page shipped two sticky
 * navs. Every page-level assertion still passed, because the duplicate lived in
 * a component the page merely returned. So the check here is broader: across
 * `components/` and the whole `(app)` tree, `<MainNav />` may appear in exactly
 * one file, and it is the layout.
 */
function filesUnder(root: string, dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...filesUnder(root, path));
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) files.push(path);
  }
  return files;
}

function barRenderers(root: string, files: string[]): string[] {
  return files
    .filter((file) => withoutComments(readFileSync(join(root, file), "utf8")).includes("<MainNav"))
    .sort();
}

test("only the group layout renders the navigation bar", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const files = [...filesUnder(root, "components"), ...filesUnder(root, APP_GROUP)];
  assert.ok(files.length > 40, `the scan found only ${files.length} files; it is not walking the tree`);

  // The bar belongs to the layout. The other renderers are the shared bodies
  // that the two boundaries outside the group ask for via `chrome`: the failure
  // panel (`app/error.tsx`) and the 404 (`app/not-found.tsx`). Both sit in the
  // root layout, outside the group, so they have no bar to inherit. Every other
  // caller gets the panel alone.
  const renderedBy = new Set([
    `${APP_GROUP}layout.tsx`,
    "components/ux/page-failure.tsx",
    "components/ux/page-missing.tsx",
  ]);
  const offenders = barRenderers(root, files).filter((file) => !renderedBy.has(file));
  assert.deepEqual(
    offenders,
    [],
    "These files render <MainNav />, but the bar belongs to app/(app)/layout.tsx alone; a component that returns it gives the page a second sticky bar:\n" +
      offenders.join("\n"),
  );
});

test("the component scan fails on a planted bar, so it can do its job", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "dao-nav-scan-"));
  try {
    mkdirSync(join(dir, "components"));
    writeFileSync(
      join(dir, "components", "planted.tsx"),
      'import { MainNav } from "@/components/layout/main-nav";\nexport function Planted() { return <MainNav />; }',
    );
    writeFileSync(
      join(dir, "components", "clean.tsx"),
      "// MainNav used to be here\nexport function Clean() { return <main />; }",
    );
    const files = filesUnder(dir, "components");
    assert.deepEqual(barRenderers(dir, files), ["components/planted.tsx"]);

    // A comment that names the bar is not a render of it.
    assert.ok(!barRenderers(dir, ["components/clean.tsx"]).length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the navigation scan fails on a planted nav-less page, so it can do its job", () => {
  const planted: AppPage = {
    path: "app/drills/planted/page.tsx",
    source: 'export default function Planted() { return <main><h1>Planted</h1></main>; }',
  };
  assert.deepEqual(missingNav([planted]), [planted.path]);

  const commented: AppPage = {
    path: "app/drills/commented/page.tsx",
    source: "// MainNav used to be here\nexport default function C() { return <main />; }",
  };
  assert.deepEqual(
    missingNav([commented]),
    [commented.path],
    "a comment that names MainNav is not a navigation bar",
  );
});

test("the navigation scan accepts a page inside the group", () => {
  const page: AppPage = {
    path: "app/(app)/drills/fixed/page.tsx",
    source: "export default function Fixed() { return <main><h1>Fixed</h1></main>; }",
  };
  assert.deepEqual(missingNav([page]), []);
  assert.deepEqual(duplicateNav([page]), []);
});

test("the duplicate scan fails on a page that renders the bar itself, so it can do its job", () => {
  const doubled: AppPage = {
    path: "app/(app)/drills/doubled/page.tsx",
    source:
      'import { MainNav } from "@/components/layout/main-nav";\nexport default function D() { return <main><MainNav /><h1>D</h1></main>; }',
  };
  assert.deepEqual(duplicateNav([doubled]), [doubled.path]);
  assert.deepEqual(
    missingNav([doubled]),
    [],
    "a bar inside the group is not a missing bar; it is a duplicate",
  );
});

test("keeps the navigation exception list honest", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const pages = appPages(root);

  for (const entry of NAV_EXEMPT_PAGES) {
    const found = pages.find((page) => page.path === entry.page);
    assert.ok(found, `${entry.page} no longer exists; delete the stale exception (${entry.reason})`);
    assert.ok(
      !withoutComments(found.source).includes("<MainNav"),
      `${entry.page} now renders <MainNav />; it does not need an exception (${entry.reason})`,
    );
  }

  const landing = readFileSync(join(root, "app/page.tsx"), "utf8");
  assert.ok(
    landing.includes("<nav"),
    "app/page.tsx is exempt because it owns its own <nav>; that nav is gone",
  );

  for (const entry of NAV_EXEMPT_PREFIXES) {
    assert.ok(
      entry.prefix.endsWith("/"),
      "a navigation exemption prefix must end on a path boundary",
    );
    const exempted = pages.filter((page) => page.path.startsWith(entry.prefix));
    assert.ok(
      exempted.length > 0,
      `${entry.prefix} no longer matches a page; delete the stale exception (${entry.reason})`,
    );
    for (const page of exempted) {
      assert.ok(
        !withoutComments(page.source).includes("<MainNav"),
        `${page.path} renders <MainNav />; ${entry.reason} is no longer true of it`,
      );
    }
  }
});

/**
 * One main landmark, and one way to skip to it.
 *
 * The nav fix above stopped at the bar. The content landmark had the same
 * shape of bug one layer down: fifty-two pages wrapped themselves in `<main>`
 * and seven did not, so keyboard and screen-reader navigation depended on
 * which page you happened to be on. `/settings` was one of the seven, and the
 * audit found it the way a learner would — "main landmark" jumped nowhere.
 *
 * So the landmark moved into the group layout beside the bar, and the bar got
 * a skip link. These tests keep both facts true: no page may re-declare
 * `<main>`, and the layout's landmark must stay addressable by the skip link.
 */
function mainRenderers(root: string, files: string[]): string[] {
  return files
    .filter((file) => withoutComments(readFileSync(join(root, file), "utf8")).includes("<main"))
    .sort();
}

test("only the group layout declares the main landmark", () => {
  const root = new URL("../../", import.meta.url).pathname;
  // `app/not-found.tsx` is outside the group (an unmatched URL never enters a
  // route group) and is the one file allowed to render both the bar and a
  // landmark for itself. It is named here so the scan still sees it.
  //
  // `components/ux/page-failure.tsx` is the shared body of the error
  // boundaries, and `components/ux/page-missing.tsx` the shared body of the two
  // 404s. Each renders the landmark only when `chrome` is set — exactly the
  // `app/error.tsx` and `app/not-found.tsx` cases, which sit in the root layout,
  // outside the group. Inside the group the same components return the panel
  // alone, so the layout's own `<main>` stays the only one.
  const files = [
    ...filesUnder(root, "components"),
    ...filesUnder(root, APP_GROUP),
    "app/not-found.tsx",
  ];
  assert.ok(files.length > 40, `the scan found only ${files.length} files; it is not walking the tree`);

  const allowed = new Set([
    `${APP_GROUP}layout.tsx`,
    "app/not-found.tsx",
    "components/ux/page-failure.tsx",
    "components/ux/page-missing.tsx",
  ]);
  const offenders = mainRenderers(root, files).filter((file) => !allowed.has(file));
  assert.deepEqual(
    offenders,
    [],
    "These files render a <main> of their own, but the landmark belongs to app/(app)/layout.tsx alone; a second one nests landmarks and makes 'skip to content' ambiguous:\n" +
      offenders.join("\n"),
  );
});

test("the group layout is what declares the landmark", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const layout = readFileSync(join(root, APP_GROUP, "layout.tsx"), "utf8");
  assert.ok(layout.includes("<main"), "app/(app)/layout.tsx no longer renders <main>");  assert.ok(
    layout.includes('id="main-content"'),
    "the landmark needs id=\"main-content\" so the skip link can address it",
  );
  assert.ok(
    layout.includes('href="#main-content"'),
    "the skip link is the only way past seventeen nav destinations without tabbing through them",
  );
});

/**
 * The 404 is the page a learner reaches by following a stale link, so it is the
 * worst place to strand them. Next's built-in not-found renders outside the
 * group: no bar, no landmark, no way back. The mobile audit found exactly that
 * (a landmark violation on a mistyped address), so the file is checked here.
 *
 * The body is shared with `app/(app)/not-found.tsx` because a page inside the
 * group that calls `notFound()` used to fall through to the root file and get a
 * second bar stacked on the group layout's own.
 */
test("the 404 keeps the bar and the landmark", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const page = withoutComments(readFileSync(join(root, "app/not-found.tsx"), "utf8"));
  assert.ok(
    /<PageMissing\s+chrome\s*\/>/.test(page),
    "app/not-found.tsx must ask the shared body for the chrome, because an unmatched URL never enters the group",
  );

  const body = withoutComments(
    readFileSync(join(root, "components/ux/page-missing.tsx"), "utf8"),
  );
  assert.ok(body.includes("<MainNav"), "the 404 body renders no navigation bar");
  assert.ok(body.includes('id="main-content"'), "the 404 body declares no main landmark");
  assert.ok(
    body.includes('href="#main-content"'),
    "the 404 body renders a bar without a skip link",
  );
  assert.ok(
    /href="\/today"/.test(body),
    "the 404 must offer a way back into the session, not just an apology",
  );
});

test("a 404 inside the group does not draw a second bar", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const page = withoutComments(
    readFileSync(join(root, APP_GROUP, "not-found.tsx"), "utf8"),
  );
  assert.ok(
    page.includes("<PageMissing />"),
    "app/(app)/not-found.tsx must render the shared body without chrome; the group layout already owns the bar and the landmark",
  );
  assert.ok(
    !page.includes("<MainNav"),
    "app/(app)/not-found.tsx renders its own navigation bar, so a notFound() inside the group stacks two",
  );
  assert.ok(
    !page.includes("<main"),
    "app/(app)/not-found.tsx renders a second main landmark inside the group layout's own",
  );
});

/**
 * One document, one title. A component that is always embedded in a page that
 * already owns the h1 must not render another: the unit page carried two
 * identical h1s (its own and the dialogue player's), so the outline restarted
 * mid-page and a screen reader announced the same title twice.
 */
test("an embedded section does not claim the page's only h1", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const player = withoutComments(
    readFileSync(join(root, "components/audio/AudioLessonPlayer.tsx"), "utf8"),
  );
  assert.ok(
    !/<h1[\s>]/.test(player),
    "the dialogue player renders an <h1>; it is only ever mounted inside the unit page, which already owns the h1 — use <h2>",
  );
});

/**
 * A `<Button>` inside a `<Link>` renders `<button>` inside `<a>`: invalid HTML,
 * and two tab stops for one destination (the browser focuses the anchor, then
 * the button), so a keyboard learner pressed Tab twice for every sign-in link.
 * The fix is `asChild`, which makes the Button *be* the link.
 */
test("a button is never nested inside a link", () => {
  const root = new URL("../../", import.meta.url).pathname;
  const files = [...filesUnder(root, "components"), ...filesUnder(root, "app")];
  const offenders = files.filter((file) =>
    /<Link\b[^>]*>\s*<Button[\s>]/.test(
      withoutComments(readFileSync(join(root, file), "utf8")),
    ),
  );
  assert.deepEqual(
    offenders,
    [],
    "These files wrap a <Button> in a <Link>. Use <Button asChild><Link>…</Link></Button> so the control renders as one anchor:\n" +
      offenders.join("\n"),
  );
});

test("the main-landmark scan fails on a planted second landmark, so it can do its job", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "dao-main-scan-"));
  try {
    mkdirSync(join(dir, "app/(app)/planted"), { recursive: true });
    mkdirSync(join(dir, "app/(app)/clean"), { recursive: true });
    writeFileSync(
      join(dir, "app/(app)/layout.tsx"),
      'export default function L({ children }) { return <main id="main-content">{children}</main>; }',
    );
    writeFileSync(
      join(dir, "app/(app)/planted/page.tsx"),
      "export default function P() { return <main><h1>Planted</h1></main>; }",
    );
    writeFileSync(
      join(dir, "app/(app)/clean/page.tsx"),
      "// <main> used to be here\nexport default function C() { return <div><h1>Clean</h1></div>; }",
    );
    const files = filesUnder(dir, "app/(app)");
    assert.deepEqual(mainRenderers(dir, files), [
      "app/(app)/layout.tsx",
      "app/(app)/planted/page.tsx",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
