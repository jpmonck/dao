import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_BODY_BYTES, readJsonBody, readJsonObject } from "./request-body";

function jsonRequest(body: string): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

/** A body with no `content-length`, so the counter is the only defence. */
function streamedRequest(text: string): Request {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      // Two chunks: a stream that crosses the ceiling mid-read, which is the
      // case a header check alone cannot catch.
      const half = Math.floor(text.length / 2);
      controller.enqueue(encoder.encode(text.slice(0, half)));
      controller.enqueue(encoder.encode(text.slice(half)));
      controller.close();
    },
  });
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: stream,
    // Node's fetch requires this for a stream body.
    duplex: "half",
  } as RequestInit & { duplex: "half" });
}

describe("readJsonBody", () => {
  it("returns an object", async () => {
    const result = await readJsonBody(jsonRequest('{"band":1,"transcript":"你好"}'));
    assert.equal(result.ok, true);
    if (result.ok) assert.deepEqual(result.value, { band: 1, transcript: "你好" });
  });

  it("rejects a body that is not an object", async () => {
    for (const body of ["null", "[]", "7", '"text"']) {
      const result = await readJsonBody(jsonRequest(body));
      assert.deepEqual(result, { ok: false, reason: "invalid" }, body);
    }
  });

  it("rejects malformed JSON instead of throwing", async () => {
    assert.deepEqual(await readJsonBody(jsonRequest("{oops")), { ok: false, reason: "invalid" });
    assert.deepEqual(await readJsonBody(jsonRequest("")), { ok: false, reason: "invalid" });
  });

  it("refuses an oversized body by its declared length", async () => {
    const huge = JSON.stringify({ text: "x".repeat(MAX_BODY_BYTES + 1) });
    assert.deepEqual(await readJsonBody(jsonRequest(huge)), { ok: false, reason: "too_large" });
  });

  it("stops reading an oversized stream at the ceiling", async () => {
    const huge = JSON.stringify({ text: "x".repeat(MAX_BODY_BYTES + 1) });
    const result = await readJsonBody(streamedRequest(huge));
    assert.deepEqual(result, { ok: false, reason: "too_large" });
  });

  it("accepts a large-but-legal body", async () => {
    const text = JSON.stringify({ text: "x".repeat(MAX_BODY_BYTES - 100) });
    const result = await readJsonBody(jsonRequest(text));
    assert.equal(result.ok, true);
  });

  it("keeps the object-or-nothing shape for existing callers", async () => {
    assert.deepEqual(await readJsonObject(jsonRequest('{"a":1}')), { a: 1 });
    assert.equal(await readJsonObject(jsonRequest("[]")), null);
  });
});
