import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { GameEngine, type PracticeSessionData } from "./GameEngine";

/**
 * Practice happens without an account.
 *
 * `GameEngine` persists game state to Supabase, but the session itself, the XP
 * maths and the browser's own progress record do not depend on it. When the
 * deployment has no account system the engine must answer with an empty result
 * rather than throwing into a route handler or an effect.
 */

const URL_KEY = "NEXT_PUBLIC_SUPABASE_URL";
const ANON_KEY = "NEXT_PUBLIC_SUPABASE_ANON_KEY";

let savedUrl: string | undefined;
let savedKey: string | undefined;

const session: PracticeSessionData = {
  type: "tones",
  duration: 120,
  accuracy: 80,
  itemsCompleted: 10,
};

beforeEach(() => {
  savedUrl = process.env[URL_KEY];
  savedKey = process.env[ANON_KEY];
  delete process.env[URL_KEY];
  delete process.env[ANON_KEY];
});

afterEach(() => {
  if (savedUrl === undefined) delete process.env[URL_KEY];
  else process.env[URL_KEY] = savedUrl;
  if (savedKey === undefined) delete process.env[ANON_KEY];
  else process.env[ANON_KEY] = savedKey;
});

describe("game engine without accounts", () => {
  it("constructs and completes a session without throwing", async () => {
    const engine = new GameEngine("learner-1");
    assert.equal(engine.accountsAvailable, false);

    const result = await engine.completePracticeSession(session);
    assert.deepEqual(result, {
      xpEarned: 0,
      newLevel: null,
      unlockedAchievements: [],
      streakUpdated: false,
    });
  });

  it("reports no cloud game state instead of failing the page", async () => {
    const engine = new GameEngine("learner-1");
    assert.equal(await engine.getGameState(), null);
    // Pure level maths still works — it does not need a database.
    assert.equal(typeof engine.getXPForLevel(2), "number");
  });
});
