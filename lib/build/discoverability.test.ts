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
