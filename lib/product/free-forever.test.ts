import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  ACCOUNTS_UNAVAILABLE,
  AuthDeadlineError,
  describeAuthFailure,
  isUnreachableError,
  withDeadline,
} from "../../app/auth/auth-error";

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
  "app/conversation/history/page.tsx",
  "app/dashboard/page.tsx",
  "app/profile/page.tsx",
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

  it("keeps anonymous progress working without the server", () => {
    // The promise is not "free but useless signed out". Both progress stores
    // that a beginner touches must exist independently of the account system.
    assert.match(source("lib/hsk/local-progress.ts"), /localStorage|Storage/);
    assert.match(source("lib/review/local.ts"), /LOCAL_REVIEW_KEY/);
  });
});

/**
 * A rejected `fetch` used to reach the password field as its own words:
 * WebKit says "Load failed", Chromium says "Failed to fetch". Neither is a
 * sentence about the learner's account, and 1,175 passing tests did not
 * notice — because none of them looked at what the auth pages render.
 */
const AUTH_PAGES = ["app/auth/sign-up/page.tsx", "app/auth/login/page.tsx"];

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
});
