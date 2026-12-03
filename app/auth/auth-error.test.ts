import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  ACCOUNTS_UNAVAILABLE,
  AUTH_DEADLINE_MS,
  MAILER_UNAVAILABLE,
  describeAuthFailure,
  withDeadline,
  type AuthSurface,
} from "./auth-error";

/**
 * The copy rules for the account pages.
 *
 * These sentences are load-bearing: they are the only thing standing between a
 * learner and the transport's own words ("Load failed", "Invalid login
 * credentials"). The module has always encoded three rules — a real 4xx answer
 * is passed through, a rejected `fetch` never is, and a broken mailer is not an
 * unreachable server — and until now nothing executed them. Adding the reset
 * surface gave them a third caller, which is the point at which "it is
 * obviously right" stops being evidence.
 */

/** A shape Supabase's `AuthError` actually has. */
function authError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

describe("describeAuthFailure", () => {
  it("never shows the transport's words, for every surface", () => {
    const surfaces: AuthSurface[] = ["sign-up", "login", "reset"];
    for (const surface of surfaces) {
      const failure = describeAuthFailure(new TypeError("Failed to fetch"), surface);
      assert.equal(failure.unreachable, true);
      assert.equal(failure.mailer, false);
      assert.equal(failure.message, ACCOUNTS_UNAVAILABLE[surface]);
      // The sentence a learner reads must never be the transport's.
      assert.doesNotMatch(failure.message, /failed to fetch/i);
    }
  });

  it("says something different per surface, because the useful advice differs", () => {
    const messages = (["sign-up", "login", "reset"] as AuthSurface[]).map((surface) =>
      describeAuthFailure(new TypeError("Load failed"), surface).message,
    );
    assert.equal(new Set(messages).size, 3);
    // Every one keeps the promise: the browser still holds the work.
    for (const message of messages) assert.match(message, /this browser/);
  });

  it("passes a real rejection through, because a wrong password is an answer", () => {
    const failure = describeAuthFailure(authError("Invalid login credentials", 400), "login");
    assert.equal(failure.unreachable, false);
    assert.equal(failure.message, "Email or password is incorrect.");
  });

  it("rewrites the provider's wording for a malformed address", () => {
    const failure = describeAuthFailure(
      authError("Unable to validate email address: invalid format", 400),
      "reset",
    );
    assert.equal(failure.unreachable, false);
    assert.equal(failure.message, "That does not look like an email address. Check it and try again.");
    assert.doesNotMatch(failure.message, /validation_failed|invalid format/i);
  });

  it("distinguishes a broken mailer from a broken account service", () => {
    const mailer = describeAuthFailure(
      authError("Error sending confirmation email", 500),
      "reset",
    );
    assert.equal(mailer.mailer, true);
    assert.equal(mailer.unreachable, false);
    assert.equal(mailer.message, MAILER_UNAVAILABLE);
    // It must not promise delivery it cannot make.
    assert.doesNotMatch(mailer.message, /we (?:have )?sent/i);

    const server = describeAuthFailure(authError("Internal server error", 503), "login");
    assert.equal(server.mailer, false);
    assert.equal(server.unreachable, true);
    assert.equal(server.message, ACCOUNTS_UNAVAILABLE.login);
  });

  it("treats a shapeless throw as no answer, not as a learner's mistake", () => {
    for (const thrown of [undefined, null, "boom", {}, 42]) {
      const failure = describeAuthFailure(thrown, "reset");
      assert.equal(failure.unreachable, true);
      assert.equal(failure.message, ACCOUNTS_UNAVAILABLE.reset);
    }
  });

  it("does not let a bare status with no message become an answer", () => {
    // A status alone is not server-authored copy; there is nothing true to say.
    const failure = describeAuthFailure({ status: 400 }, "login");
    assert.equal(failure.unreachable, true);
  });
});

describe("withDeadline", () => {
  it("resolves promptly when the work does", async () => {
    assert.equal(await withDeadline(Promise.resolve("ok"), 1000), "ok");
  });

  it("rejects with a deadline error when the project black-holes the request", async () => {
    const pending = new Promise<string>(() => undefined);
    await assert.rejects(withDeadline(pending, 20), /did not answer in time/);
  });

  it("gives the account service long enough to finish a cold start", () => {
    // The comment's own number: a paused project takes tens of seconds to boot,
    // and 4 s was inside that window, so a login that would have succeeded was
    // reported as unavailable.
    assert.ok(AUTH_DEADLINE_MS >= 10_000);
    assert.ok(AUTH_DEADLINE_MS < 60_000);
  });
});
