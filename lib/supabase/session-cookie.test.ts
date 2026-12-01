import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { hasSessionCookie } from "./session-cookie";

/**
 * This question gates a ~250 kB download on every page, so it has to be
 * conservative in the cheap direction: a false negative means a signed-in
 * learner briefly sees the signed-out account slot, a false positive means
 * every anonymous learner pays for a script they cannot use. Both are bad; the
 * test pins the exact cookie shapes the provider writes.
 */
describe("session cookie detection", () => {
  it("finds a session written by the provider", () => {
    assert.equal(hasSessionCookie("sb-abcd1234-auth-token=base64url.token"), true);
  });

  it("finds a session split into numbered chunks", () => {
    assert.equal(
      hasSessionCookie("dao.theme.v1=dark; sb-abcd1234-auth-token.0=part-one; sb-abcd1234-auth-token.1=part-two"),
      true,
    );
  });

  it("does not treat the PKCE verifier alone as a session", () => {
    // A verifier is written at the *start* of sign-in, before any session
    // exists. Fetching the account library for it would cost a download to
    // learn that nobody is signed in yet.
    assert.equal(hasSessionCookie("sb-abcd1234-auth-token-code-verifier=abc"), false);
  });

  it("does not mistake another cookie for a session", () => {
    for (const cookie of [
      "",
      "dao.theme.v1=dark",
      "dao.review.v1=%7B%7D",
      "xsb-abcd1234-auth-token=nope",
      "sb-abcd1234-access-token=nope",
    ]) {
      assert.equal(hasSessionCookie(cookie), false, cookie);
    }
  });

  it("answers signed out where there is no document", () => {
    // Node has no `document`; the helper must not throw during a server render
    // or a test run.
    assert.equal(hasSessionCookie(), false);
  });
});
