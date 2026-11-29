import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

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
