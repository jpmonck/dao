import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildSpeakingPlan } from "./plan";
import { runTurn } from "./turn";

const PLAN = buildSpeakingPlan({ band: 1, seed: 1 });
const FIRST = PLAN.exchanges[0]!;

function fakeFetch(content: string, status = 200): typeof fetch {
  return (async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content } }] }),
      { status, headers: { "content-type": "application/json" } },
    )) as typeof fetch;
}

describe("one turn", () => {
  it("grades the first answer against the authored plan", async () => {
    const result = await runTurn(
      {
        band: 1,
        seed: 1,
        index: 0,
        attempt: 1,
        transcript: FIRST.expectedHanzi,
      },
      { apiKey: "" },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.evaluation.verdict, "understood");
    assert.equal(result.turn.branch, "advance");
    assert.equal(result.turn.next, 1);
    assert.equal(result.model.configured, false);
    assert.match(result.model.note!, /No model is connected/);
  });

  it("repeats the line once, then moves on", async () => {
    const first = await runTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: "今天天气很好" },
      { apiKey: "" },
    );
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.evaluation.verdict, "unclear");
    assert.equal(first.turn.branch, "repair");
    assert.equal(first.turn.next, 0);
    assert.equal(first.turn.showModel, true);

    const second = await runTurn(
      { band: 1, seed: 1, index: 0, attempt: 2, transcript: "今天天气很好" },
      { apiKey: "" },
    );
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.turn.branch, "move-on");
    assert.equal(second.turn.next, 1);
  });

  it("rejects an index outside the plan", async () => {
    const result = await runTurn(
      { band: 1, seed: 1, index: 9, attempt: 1, transcript: "是" },
      { apiKey: "" },
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.status, 400);
    assert.match(result.error, /outside this loop/);
  });

  it("uses a model line only after the first answer lands", async () => {
    let calls = 0;
    const result = await runTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      {
        apiKey: "test-key",
        fetchImpl: (async (input: RequestInfo | URL) => {
          calls += 1;
          assert.match(String(input), /api\.deepseek\.com/);
          return new Response(JSON.stringify({ choices: [{ message: { content: '{"reply":"好"}' } }] }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }) as typeof fetch,
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(calls, 1);
    assert.equal(result.model.used, true);
    assert.equal(result.turn.hanzi, "好");
    assert.equal(result.turn.audio, null, "a model line has no request-time TTS clip");
  });

  it("does not spend a model call on a retry", async () => {
    let calls = 0;
    const result = await runTurn(
      { band: 1, seed: 1, index: 0, attempt: 2, transcript: FIRST.expectedHanzi },
      {
        apiKey: "test-key",
        fetchImpl: (async () => {
          calls += 1;
          return new Response("{}");
        }) as typeof fetch,
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(calls, 0);
    assert.equal(result.model.used, false);
    assert.equal(result.turn.hanzi, FIRST.followUpHanzi);
  });

  it("falls back to the authored line when the model answers 401", async () => {
    const result = await runTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      { apiKey: "bad-key", fetchImpl: fakeFetch("", 401) },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.turn.hanzi, FIRST.followUpHanzi);
    assert.equal(result.model.used, false);
    assert.match(result.model.note!, /401/);
  });
});
