import assert from "node:assert/strict";
import test from "node:test";

import { sessionLede } from "./lede";

test("a finished session only says it is recorded when the write landed", () => {
  assert.equal(
    sessionLede({ finished: true, hasSession: true, saved: true }),
    "The session is recorded in this browser. Nothing was sent anywhere.",
  );
  const refused = sessionLede({ finished: true, hasSession: true, saved: false });
  assert.match(refused, /refused to keep the session/);
  assert.doesNotMatch(refused, /is recorded/);
});

test("an active session does not promise a resume after a refused write", () => {
  assert.equal(
    sessionLede({ finished: false, hasSession: true, saved: true }),
    "Close the tab and come back; it resumes where you left it.",
  );
  const refused = sessionLede({ finished: false, hasSession: true, saved: false });
  assert.match(refused, /refused to keep the session/);
  assert.doesNotMatch(refused, /resumes where you left it/);
});

test("the idle lede makes no storage claim", () => {
  const idle = sessionLede({ finished: false, hasSession: false, saved: null });
  assert.doesNotMatch(idle, /recorded|kept|resumes/);
});
