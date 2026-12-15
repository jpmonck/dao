import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildSpeakingPlan } from "./plan";
import { runTurn, streamTurn } from "./turn";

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
    assert.match(result.model.note!, /No AI tutor is connected/);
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

/** A fake DeepSeek streaming response: `content` chunks wrapped in SSE frames. */
function sseFetch(pieces: string[]): typeof fetch {
  return (async () => {
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const piece of pieces) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ choices: [{ delta: { content: piece } }] })}\n\n`,
              ),
            );
          }
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        },
      }),
      { status: 200, headers: { "content-type": "text/event-stream" } },
    );
  }) as typeof fetch;
}

describe("one streamed turn", () => {
  it("hands over the model's line as it arrives and times the first character", async () => {
    let clock = 1_000;
    const now = () => (clock += 100);
    const seen: string[] = [];
    const result = await streamTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      {
        apiKey: "test-key",
        now,
        fetchImpl: sseFetch(['{"reply":"', "你", "好", "！", "再", "见", "！", '"}']),
        onText: (text) => seen.push(text),
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const reply = "你好！再见！";
    assert.equal(seen.join(""), reply, "no JSON reached the caller");
    assert.deepEqual(seen, [...reply], "handed over one character at a time");
    assert.equal(result.turn.model.used, true);
    assert.equal(result.turn.turn.hanzi, reply);
    // The clock advanced once per call to `now`, so the first token is a real
    // measurement rather than whatever `Date.now()` happened to be.
    assert.equal(typeof result.firstTokenAt, "number");
    assert.equal(result.retract, false);
  });

  it("stops at a character the learner has not met and asks the caller to retract", async () => {
    const seen: string[] = [];
    const result = await streamTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      {
        apiKey: "test-key",
        // 鑫 is nowhere in HSK 1's met set.
        fetchImpl: sseFetch(['{"reply":"好鑫"}']),
        onText: (text) => seen.push(text),
      },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.turn.model.used, false, "the authored line is used instead");
    assert.equal(result.turn.turn.hanzi, FIRST.followUpHanzi);
    assert.equal(seen.join(""), "好", "the valid prefix was already shown");
    assert.equal(result.retract, true, "so the caller must replace it");
    assert.match(result.turn.model.note!, /not met/);
  });

  it("streams nothing when there is no model, and says so", async () => {
    const seen: string[] = [];
    const result = await streamTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      { apiKey: "", onText: (text) => seen.push(text) },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.deepEqual(seen, []);
    assert.equal(result.firstTokenAt, null);
    assert.equal(result.turn.model.configured, false);
    assert.match(result.turn.model.note!, /No AI tutor is connected/);
  });

  it("falls back to the authored line when the stream dies mid-sentence", async () => {
    // Deliver one frame, then break the connection on the next read. Erroring
    // inside `start` would discard the queued frame, which is a different test.
    const failing = (async () => {
      const encoder = new TextEncoder();
      let sent = 0;
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent === 0) {
              sent += 1;
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({ choices: [{ delta: { content: '{"reply":"好' } }] })}\n\n`,
                ),
              );
              return;
            }
            controller.error(new Error("connection reset"));
          },
        }),
        { status: 200, headers: { "content-type": "text/event-stream" } },
      );
    }) as typeof fetch;

    const seen: string[] = [];
    const result = await streamTurn(
      { band: 1, seed: 1, index: 0, attempt: 1, transcript: FIRST.expectedHanzi },
      { apiKey: "test-key", fetchImpl: failing, onText: (text) => seen.push(text) },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.turn.turn.hanzi, FIRST.followUpHanzi);
    assert.equal(result.turn.model.used, false);
    assert.equal(seen.join(""), "好", "what was shown is reported back for replacement");
    assert.equal(result.retract, true);
  });

  it("keeps the desync refusal before any stream is opened", async () => {
    const result = await streamTurn(
      {
        band: 1,
        seed: 1,
        index: 0,
        attempt: 1,
        transcript: "是",
        exchangeId: "hsk9-u999.0",
      },
      { apiKey: "", onText: () => undefined },
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.status, 409);
  });
});
