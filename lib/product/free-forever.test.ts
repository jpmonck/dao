import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  ACCOUNTS_UNAVAILABLE,
  AUTH_DEADLINE_MS,
  AuthDeadlineError,
  MAILER_UNAVAILABLE,
  describeAuthFailure,
  isUnreachableError,
  withDeadline,
} from "../../app/auth/auth-error";
import {
  SLOW_HINT,
  SLOW_HINT_MS,
  pendingLabel,
  pendingStatus,
  slowHintVisible,
} from "../../components/auth/pending";
import { DEFAULT_NEXT, safeNextPath } from "../../app/auth/callback/next-path";

/**
 * Dao is free, forever, for everyone. That is a product decision, and product
 * decisions rot when only prose defends them: the next person to add a "sign in
 * to continue" button will be acting in good faith, because a login wall is the
 * normal way software behaves.
 *
 * So the rule is executable:
 *
 *  1. No page may redirect an anonymous reader to `/auth/login` for content.
 *     Only pages showing *your own* data (dashboard, profile, history) may,
 *     because there is nothing to show until we know who you are.
 *  2. No learner-facing file may carry the vocabulary of selling: paywalls,
 *     trials, plans, upgrades, subscriptions.
 *
 * Auth still exists. It carries progress between devices. It never unlocks a
 * lesson.
 */

const ROOT = new URL("../..", import.meta.url).pathname;

/** Pages whose whole subject is one person's private state. */
const PERSONAL_STATE_PAGES = [
  "app/(app)/conversation/history/page.tsx",
  "app/(app)/dashboard/page.tsx",
  "app/(app)/profile/page.tsx",
];

function walk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(relative, found);
    else if (/\.(tsx|ts)$/.test(entry.name) && !entry.name.endsWith(".test.ts")) {
      found.push(relative);
    }
  }
  return found;
}

function source(file: string): string {
  return readFileSync(join(ROOT, file), "utf8");
}

/** Comments explain decisions; only shipped text and code can gate or sell. */
function withoutComments(file: string): string {
  return source(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const LEARNER_FACING = [...walk("app"), ...walk("components")];

describe("free forever", () => {
  it("never sends an anonymous reader to a login screen for content", () => {
    const gated = LEARNER_FACING.filter((file) =>
      /redirect\(\s*["'`]\/auth\/login["'`]\s*\)/.test(withoutComments(file)),
    ).sort();

    const unexpected = gated.filter((file) => !PERSONAL_STATE_PAGES.includes(file));

    assert.deepEqual(
      unexpected,
      [],
      "Content is free. If this page is not about one person's private data, it must render for anonymous readers and offer sign-in as a way to carry progress, not as a condition.",
    );
  });

  it("keeps the personal-state allowlist honest", () => {
    // An allowlist that outlives its reason is how a wall gets built one
    // exception at a time. Each entry must still be gating, or it is deleted.
    const stale = PERSONAL_STATE_PAGES.filter(
      (file) => !/redirect\(\s*["'`]\/auth\/login["'`]\s*\)/.test(withoutComments(file)),
    );
    assert.deepEqual(stale, [], "These pages no longer gate; remove them from the allowlist");
  });

  it("does not sell the product to learners", () => {
    const forbidden: Array<[string, RegExp]> = [
      ["paywall", /\bpaywall\b/i],
      ["a plan", /\byour subscription\b|\bsubscription (plan|tier|required|needed|renewal)\b|\bsubscribe (now|today)\b/i],
      ["pricing", /\bpricing\b/i],
      ["premium", /\bpremium\b/i],
      ["a free trial", /\bfree trial\b|\btrial period\b|\bstart your trial\b/i],
      ["upgrading", /\bupgrade (to|now|your|today)\b|\bpro plan\b/i],
      ["a sign-in wall", /\bsign in to (continue|unlock|access|start|view)\b/i],
      ["a sign-up wall", /\b(sign up|register) to (continue|unlock|access|start)\b/i],
    ];

    const offenders: string[] = [];
    for (const file of LEARNER_FACING) {
      const text = withoutComments(file);
      for (const [label, pattern] of forbidden) {
        if (pattern.test(text)) offenders.push(`${file}: ${label}`);
      }
    }

    assert.deepEqual(offenders, [], "Dao is free forever; learner-facing copy must not sell or gate");
  });

  it("does not ship an unfinished surface as a promise", () => {
    // Settings once offered three cards that said "coming soon". A learner who
    // opens a control and finds a promise learns that the app is not finished;
    // either the control works, or the card does not exist.
    const placeholders: Array<[string, RegExp]> = [
      ["a coming-soon card", /\bcoming soon\b/i],
      ["lorem ipsum", /\blorem ipsum\b/i],
      ["a placeholder notice", /\bplaceholder (text|copy|content)\b/i],
      ["not implemented", /\bnot (yet )?implemented\b/i],
    ];

    const offenders: string[] = [];
    for (const file of LEARNER_FACING) {
      const text = withoutComments(file);
      for (const [label, pattern] of placeholders) {
        if (pattern.test(text)) offenders.push(`${file}: ${label}`);
      }
    }

    assert.deepEqual(
      offenders,
      [],
      "Build the control, or remove it. A visible promise of a future feature is scaffolding the learner can see.",
    );
  });

  it("keeps anonymous progress working without the server", () => {
    // The promise is not "free but useless signed out". Both progress stores
    // that a beginner touches must exist independently of the account system.
    assert.match(source("lib/hsk/local-progress.ts"), /localStorage|Storage/);
    assert.match(source("lib/review/local.ts"), /LOCAL_REVIEW_KEY/);
  });

  it("computes achievements from this browser, not from being signed in", () => {
    const file = "components/game/AchievementSystem.tsx";
    const text = withoutComments(file);

    // The old loader returned before clearing `loading` when there was no
    // session, so a signed-out learner saw nothing at all. Evidence on the
    // device is enough to render a real badge list.
    assert.doesNotMatch(
      text,
      /if \(!user\) return;/,
      `${file} still abandons anonymous learners before rendering`,
    );
    assert.match(
      text,
      /readLocalAchievementSnapshot/,
      `${file} must read the browser's own evidence`,
    );
    assert.match(text, /readPracticeLog/);
    assert.match(text, /readCompletedUnits/);
    assert.match(text, /readLocalReviewCards/);
    assert.match(text, /readLocalRadicals/);
    assert.match(
      text,
      /mergeSnapshots/,
      `${file} must keep the signed-in rows additive, not replace local evidence`,
    );
  });
});

/**
 * A rejected `fetch` used to reach the password field as its own words:
 * WebKit says "Load failed", Chromium says "Failed to fetch". Neither is a
 * sentence about the learner's account, and 1,175 passing tests did not
 * notice — because none of them looked at what the auth pages render.
 */
const AUTH_PAGES = [
  "app/auth/sign-up/page.tsx",
  "app/auth/login/page.tsx",
  "app/auth/sign-up-success/page.tsx",
];

describe("auth says what is true when accounts are unreachable", () => {
  it("never copies a transport error's own message into the auth UI", () => {
    for (const file of AUTH_PAGES) {
      const text = withoutComments(file);
      assert.doesNotMatch(
        text,
        /\b(?:error|err|cause)\.message\b/,
        `${file} reads a raw error message; run it through describeAuthFailure so a transport string cannot reach JSX`,
      );
      assert.match(
        text,
        /describeAuthFailure\(/,
        `${file} must classify auth failures rather than printing them`,
      );
    }
  });

  it("names where progress lives when accounts are temporarily unavailable", () => {
    const copy = source("app/auth/auth-error.ts");
    const message = ACCOUNTS_UNAVAILABLE["sign-up"];

    assert.match(message, /Accounts are temporarily unavailable\./);
    assert.match(message, /Your progress is saved in this browser/);
    assert.match(message, /carry it to other devices/);
    assert.ok(
      copy.includes(message),
      "the shipped copy must be the constant the panel renders, not a second draft",
    );
    assert.match(
      source("app/auth/accounts-unavailable.tsx"),
      /accountsUnavailableMessage\(surface\)/,
      "the panel must render the shared sentence",
    );
    assert.doesNotMatch(
      message,
      /\b(?:paywall|premium|subscription|free trial|upgrade|pricing)\b/i,
    );
  });
});

describe("auth failure classification", () => {
  const transportFailures: Array<[string, unknown]> = [
    ["WebKit's Load failed", new TypeError("Load failed")],
    ["Chromium's Failed to fetch", new TypeError("Failed to fetch")],
    [
      "a refused socket",
      Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:443"), {
        code: "ECONNREFUSED",
      }),
    ],
    [
      "an axios-style NetworkError",
      Object.assign(new Error("Network Error"), {
        name: "NetworkError",
        isAxiosError: true,
      }),
    ],
    [
      "a Node fetch failure with a DNS cause",
      Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("getaddrinfo ENOTFOUND"), {
          code: "ENOTFOUND",
        }),
      }),
    ],
    ["a deadline", new AuthDeadlineError()],
  ];

  for (const [label, error] of transportFailures) {
    it(`treats ${label} as unreachable`, () => {
      assert.equal(isUnreachableError(error), true);
      assert.equal(describeAuthFailure(error, "sign-up").unreachable, true);
    });
  }

  it("does not mistake a wrong password for an unreachable host", () => {
    const wrongPassword = Object.assign(new Error("Invalid login credentials"), {
      name: "AuthApiError",
      status: 400,
      code: "invalid_credentials",
    });

    assert.equal(isUnreachableError(wrongPassword), false);

    const failure = describeAuthFailure(wrongPassword, "login");
    assert.equal(failure.unreachable, false);
    assert.match(failure.message, /password/i);
    assert.notEqual(failure.message, ACCOUNTS_UNAVAILABLE.login);
  });

  it("lets a hung request settle into the honest sentence", async () => {
    await assert.rejects(
      withDeadline(new Promise<never>(() => {}), 20),
      (error: unknown) => error instanceof AuthDeadlineError,
    );
  });

  it("turns a mailer rate limit into a sentence, not the provider's words", () => {
    const limited = Object.assign(new Error("email rate limit exceeded"), {
      name: "AuthApiError",
      status: 429,
      code: "over_email_send_rate_limit",
    });

    const failure = describeAuthFailure(limited, "sign-up");
    assert.equal(failure.unreachable, false);
    assert.doesNotMatch(failure.message, /email rate limit exceeded/i);
    assert.match(failure.message, /wait/i);
    assert.match(failure.message, /spam/i);
  });

  it("still reports a real credentials rejection as credentials", () => {
    const wrongPassword = Object.assign(new Error("Invalid login credentials"), {
      name: "AuthApiError",
      status: 400,
      code: "invalid_credentials",
    });

    const failure = describeAuthFailure(wrongPassword, "login");
    assert.equal(failure.unreachable, false);
    assert.equal(failure.mailer, false);
    assert.equal(failure.message, "Email or password is incorrect.");
    assert.notEqual(failure.message, ACCOUNTS_UNAVAILABLE.login);
  });
});

/**
 * The live shape of a project with no SMTP configured: sign-up answers
 *
 *   500 {"error_code":"unexpected_failure","msg":"Error sending confirmation email"}
 *
 * The old classifier funnelled every non-4xx into "accounts are temporarily
 * unavailable", which is false in both halves — the account service answered,
 * and the mail will never arrive, not merely late. It needs its own sentence,
 * and the match must stay narrow: a bare 500 is still "unavailable".
 */
describe("a broken mailer is not an unreachable account service", () => {
  it("names the mailer for the live 500, and promises no delivery", () => {
    const noSmtp = Object.assign(new Error("Error sending confirmation email"), {
      name: "AuthApiError",
      status: 500,
      code: "unexpected_failure",
    });

    const failure = describeAuthFailure(noSmtp, "sign-up");
    assert.equal(failure.unreachable, false, "the account service answered");
    assert.equal(failure.mailer, true);
    assert.equal(failure.message, MAILER_UNAVAILABLE);
    assert.notEqual(failure.message, ACCOUNTS_UNAVAILABLE["sign-up"]);
    // The provider's own words must not reach the learner.
    assert.doesNotMatch(failure.message, /error sending/i);
    // No promise that the email will turn up.
    assert.doesNotMatch(failure.message, /will (?:arrive|be delivered|send)/i);
    assert.match(failure.message, /browser/i, "it must say where progress still lives");
  });

  it("keeps a bare 5xx as the unreachable sentence", () => {
    const generic = Object.assign(new Error("Internal server error"), {
      name: "AuthApiError",
      status: 500,
      code: "unexpected_failure",
    });

    const failure = describeAuthFailure(generic, "sign-up");
    assert.equal(failure.unreachable, true);
    assert.equal(failure.mailer, false);
    assert.equal(failure.message, ACCOUNTS_UNAVAILABLE["sign-up"]);
  });

  it("does not read a mailer phrase on a 4xx as a mailer failure", () => {
    const rejected = Object.assign(new Error("Email address is invalid"), {
      name: "AuthApiError",
      status: 422,
    });

    const failure = describeAuthFailure(rejected, "sign-up");
    assert.equal(failure.mailer, false);
    assert.notEqual(failure.message, MAILER_UNAVAILABLE);
  });
});

/**
 * The deadline used to be four seconds, which is inside the boot window of a
 * Supabase project coming back from a pause: the first request boots Postgres
 * and GoTrue and takes tens of seconds, while every later one answers in ~50 ms.
 * A login that would have succeeded was being labelled "unavailable". The
 * pending state below is what keeps the longer wait legible.
 */
describe("the auth deadline is outside the cold-start window", () => {
  it("allows a paused project to finish booting", () => {
    assert.equal(AUTH_DEADLINE_MS, 15000);
    assert.ok(
      AUTH_DEADLINE_MS >= 12000,
      "four seconds sat inside the cold boot, so a successful login was mislabelled",
    );
    assert.ok(
      AUTH_DEADLINE_MS <= 20000,
      "beyond ~20 s a learner is staring at a spinner; a dead host must stay fast",
    );
  });

  it("still settles a hung request", async () => {
    await assert.rejects(
      withDeadline(new Promise<never>(() => {}), 20),
      (error: unknown) => error instanceof AuthDeadlineError,
    );
  });
});

describe("the pending state is honest and late", () => {
  it("hides the wake-up line for a normal request", () => {
    assert.equal(slowHintVisible(false, 0), false);
    assert.equal(slowHintVisible(true, 0), false);
    assert.equal(slowHintVisible(true, SLOW_HINT_MS - 1), false);
    assert.equal(slowHintVisible(true, SLOW_HINT_MS), true);
  });

  it("shows the work immediately and the length of the wait only later", () => {
    assert.equal(pendingStatus(false, 10000, "login"), "");
    assert.equal(pendingStatus(true, 0, "login"), pendingLabel("login"));
    assert.equal(pendingStatus(true, 0, "sign-up"), pendingLabel("sign-up"));
    assert.equal(pendingStatus(true, SLOW_HINT_MS, "login"), SLOW_HINT);
    assert.match(pendingLabel("login"), /signing you in/i);
    assert.match(pendingLabel("sign-up"), /creating your account/i);
    assert.match(SLOW_HINT, /wakes? up/i);
  });

  it("keeps the hint late enough that a normal login does not read as slow", () => {
    assert.ok(SLOW_HINT_MS >= 3000, "the wake-up line must not appear on a 50 ms login");
    assert.ok(SLOW_HINT_MS < AUTH_DEADLINE_MS, "the hint must arrive before the deadline gives up");
  });

  it("renders as a disabled, busy control announced through a live region", () => {
    for (const file of ["app/auth/login/page.tsx", "app/auth/sign-up/page.tsx"]) {
      const page = withoutComments(file);
      assert.match(page, /aria-busy=\{isLoading\}/, `${file} must mark the control busy`);
      assert.match(page, /disabled=\{isLoading\}/, `${file} must disable submit while in flight`);
      assert.match(page, /role="status"/, `${file} needs a status region`);
      assert.match(page, /aria-live="polite"/, `${file} must announce the change`);
      assert.match(page, /pendingLabel\(/, `${file} must label the work, not just swap text`);
      assert.match(page, /usePendingStatus\(isLoading/, `${file} must drive the state from the request`);
    }
  });
});

/**
 * The confirmation email used to point at /dashboard. With the PKCE flow the
 * link carries `?code=…` and the verifier lives in the browser, so landing on
 * the dashboard exchanged nothing: the learner clicked a valid link and stayed
 * signed out. The callback is what turns the link into a session, and the
 * `next` parameter it accepts is attacker-controlled, so it is guarded.
 */
describe("the confirmation callback", () => {
  const route = withoutComments("app/auth/callback/route.ts");

  it("exists and handles every shape the provider sends", () => {
    assert.match(route, /export async function GET\(/);
    assert.match(route, /exchangeCodeForSession\(code\)/, "a PKCE `code` must be exchanged");
    assert.match(route, /verifyOtp\(\{/, "a `token_hash` must be verified");
    assert.match(route, /token_hash/);
    assert.match(route, /type/, "verifyOtp requires the token type");
    assert.match(route, /params\.has\("error"\)/, "provider errors must be handled");
    assert.match(route, /"missing"/, "a missing-parameter case must be handled");
  });

  it("checks that a session really exists before redirecting", () => {
    assert.match(route, /data\.session/, "the exchange must be required to return a session");
    assert.match(route, /auth\.getUser\(\)/, "the session must be read back before the redirect");
    assert.match(route, /if \(!user\)/, "a failed read must not redirect to a signed-in page");
  });

  it("is where sign-up sends the confirmation email", () => {
    const signUp = withoutComments("app/auth/sign-up/page.tsx");
    assert.match(
      signUp,
      /emailRedirectTo:\s*`\$\{window\.location\.origin\}\/auth\/callback`/,
      "emailRedirectTo must point at the callback, not at /dashboard",
    );
  });
});

describe("the confirmation callback only leaves for a same-origin path", () => {
  const cases: Array<[string, string, string]> = [
    ["an absolute off-site URL", "https://evil.example", DEFAULT_NEXT],
    ["a protocol-relative host", "//evil.example", DEFAULT_NEXT],
    ["a javascript: URL", "javascript:alert(1)", DEFAULT_NEXT],
    ["the default dashboard", "/dashboard", "/dashboard"],
    ["a traversal path", "../etc/passwd", DEFAULT_NEXT],
    ["an empty value", "", DEFAULT_NEXT],
    ["a backslash host", "/\\evil.example", DEFAULT_NEXT],
    ["an encoded protocol-relative host", "/%2F%2Fevil.example", DEFAULT_NEXT],
    ["an encoded traversal path", "/%2e%2e/etc/passwd", DEFAULT_NEXT],
    ["the callback itself", "/auth/callback?code=x", DEFAULT_NEXT],
  ];

  for (const [label, value, expected] of cases) {
    it(`rejects ${label}`, () => {
      assert.equal(safeNextPath(value), expected);
    });
  }

  it("keeps a path with a query string", () => {
    assert.equal(safeNextPath("/progress?tab=atlas"), "/progress?tab=atlas");
  });

  it("treats a missing value as the default", () => {
    assert.equal(safeNextPath(null), DEFAULT_NEXT);
    assert.equal(safeNextPath(undefined), DEFAULT_NEXT);
  });
});

describe("the confirmation screen is honest about email", () => {
  const success = withoutComments("app/auth/sign-up-success/page.tsx");

  it("offers a resend action that calls the provider's API", () => {
    assert.match(success, /supabase\.auth\.resend\(\{/);
    assert.match(success, /type:\s*"signup"/);
    assert.match(success, /describeAuthFailure\(/, "rate limits must go through the classifier");
  });

  it("does not promise that the email will arrive", () => {
    assert.doesNotMatch(success, /we['’]ve sent you a confirmation link/i);
    assert.doesNotMatch(success, /will (?:arrive|be delivered)/i);
    assert.match(success, /spam/i, "spam filtering is a real outcome and must be named");
    assert.match(success, /handful/i, "the built-in mailer's per-hour limit must be named");
    assert.match(success, /take several minutes/i);
  });

  it("does not tell a repeat sign-up that a new email was sent", () => {
    const signUp = withoutComments("app/auth/sign-up/page.tsx");
    assert.match(
      signUp,
      /identities\.length === 0/,
      "an address whose account is already confirmed gets no email; the form must say so",
    );
  });
});
