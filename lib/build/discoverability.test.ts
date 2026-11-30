import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
